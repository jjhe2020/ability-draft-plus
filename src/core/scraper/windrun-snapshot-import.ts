import type { Database, SqlValue } from 'sql.js'
import type { PriorityRow } from '@shared/ability-priority'

interface SnapshotStat {
  abilityId: number
  ownerHero?: number
  numPicks: number
  ignored?: number
  avgPickPosition: number
  wins: number
  winrate: number
  pickRate: number
}

/** Each complete draft offers 48 abilities and 12 models. The second total
 * independently checks that partial exports are not treated as whole games. */
export function windrunPoolAppearances(
  stats: readonly Pick<SnapshotStat, 'abilityId' | 'numPicks' | 'ignored'>[],
): Record<number, number> | null {
  const counts: Record<number, number> = {}
  let abilitySlots = 0
  let modelSlots = 0
  for (const { abilityId, numPicks, ignored } of stats) {
    if (
      !Number.isSafeInteger(numPicks) ||
      numPicks < 0 ||
      ignored === undefined ||
      !Number.isSafeInteger(ignored) ||
      ignored < 0
    )
      return null
    const offered = numPicks + ignored
    if (abilityId > 0) {
      counts[abilityId] = offered
      abilitySlots += offered
    } else if (abilityId < 0) {
      modelSlots += offered
    }
  }
  return abilitySlots > 0 && abilitySlots % 48 === 0 && abilitySlots === 4 * modelSlots
    ? counts
    : null
}

export interface WindrunSnapshot {
  stats: SnapshotStat[]
  patches: string[]
  updatedAt: string
}

export interface SnapshotImportSource {
  filename: string
  sha256: string
  importedAt: string
}

export function validateWindrunSnapshot(input: unknown): WindrunSnapshot {
  const data = (input as { data?: Record<string, unknown> } | null)?.data
  if (!data || !Array.isArray(data.abilityStats) || data.abilityStats.length === 0) {
    throw new Error('Expected a non-empty Windrun data.abilityStats array')
  }
  const ids = new Set<number>()
  for (const row of data.abilityStats) {
    if (
      !row ||
      !Number.isSafeInteger(row.abilityId) ||
      row.abilityId === 0 ||
      ids.has(row.abilityId) ||
      !Number.isSafeInteger(row.numPicks) ||
      row.numPicks <= 0 ||
      !Number.isSafeInteger(row.wins) ||
      row.wins < 0 ||
      row.wins > row.numPicks ||
      !Number.isFinite(row.avgPickPosition) ||
      row.avgPickPosition < 0 ||
      !Number.isFinite(row.winrate) ||
      row.winrate < 0 ||
      row.winrate > 1 ||
      !Number.isFinite(row.pickRate) ||
      row.pickRate < 0 ||
      row.pickRate > 1
    ) {
      throw new Error(`Invalid or duplicate Windrun statistic: ${row?.abilityId}`)
    }
    ids.add(row.abilityId)
  }
  const patches = (data.patches as { overall?: unknown } | undefined)?.overall
  if (
    !Array.isArray(patches) ||
    !patches.length ||
    !patches.every((p) => typeof p === 'string' && p)
  ) {
    throw new Error('Expected data.patches.overall patch names')
  }
  if (typeof data._lastUpdated !== 'string' || !Number.isFinite(Date.parse(data._lastUpdated))) {
    throw new Error('Expected a valid Windrun data._lastUpdated timestamp')
  }
  return {
    stats: data.abilityStats as SnapshotStat[],
    patches,
    updatedAt: new Date(data._lastUpdated).toISOString(),
  }
}

function rows(db: Database, sql: string): Record<string, SqlValue>[] {
  const result = db.exec(sql)[0]
  return result
    ? result.values.map((values) =>
        Object.fromEntries(result.columns.map((key, index) => [key, values[index]])),
      )
    : []
}

// The offline /abilities export only has IDs. These entries joined the draft
// pool after the bundled 7.41f seed. Valve datafeed/herodata supplies the
// names and slots (1/2/3 = Q/W/E, 0 = ultimate). Never infer slots from IDs
// or pick order. Keep this module self-contained for the CLI importer.
const draftAdditions = [
  {
    id: 84,
    name: 'ogremagi',
    displayName: 'Ogre Magi',
    abilities: [{ id: 5441, name: 'ogre_magi_multicast', displayName: 'Multicast', slot: 0 }],
  },
  {
    id: 150,
    name: 'bex',
    displayName: 'Bex & Bogg',
    abilities: [
      { id: 1968, name: 'bex_cosmic_horrors', displayName: 'Cosmic Horrors', slot: 1 },
      { id: 1970, name: 'bex_eldritch_grasp', displayName: 'Eldritch Grasp', slot: 2 },
      { id: 1964, name: 'bex_shriek', displayName: 'Shriek of Shuggoth', slot: 3 },
      { id: 1966, name: 'bex_howling_mass', displayName: 'The Howling Mass', slot: 0 },
    ],
  },
] as const

/** Add only requested entries and their parents. Local hero_id values are
 * assigned by SQLite and generally differ from the Valve/Windrun IDs. */
function addMissingDraftEntries(db: Database, stats: readonly SnapshotStat[]): void {
  const requested = new Map(stats.map((stat) => [stat.abilityId, stat]))
  for (const hero of draftAdditions) {
    const skills = hero.abilities.filter(({ id }) => requested.has(id))
    if (!requested.has(-hero.id) && !skills.length) continue

    // A legacy row may already have the canonical name but no Windrun ID.
    // Reuse that row without replacing its primary key or related data.
    db.run(
      `INSERT INTO Heroes (windrun_id, name, display_name)
       SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM Heroes WHERE windrun_id = ?)
       ON CONFLICT(name) DO UPDATE SET windrun_id = excluded.windrun_id,
         display_name = COALESCE(Heroes.display_name, excluded.display_name)
       WHERE Heroes.windrun_id IS NULL`,
      [hero.id, hero.name, hero.displayName, hero.id],
    )
    for (const skill of skills) {
      const owner = requested.get(skill.id)?.ownerHero
      if (owner !== undefined && owner !== hero.id)
        throw new Error(`Unexpected owner for Windrun ability ${skill.id}: ${owner}`)
      db.run(
        `INSERT INTO Abilities (windrun_id, name, display_name, hero_id, ability_order, is_ultimate)
         SELECT ?, ?, ?, hero_id, ?, ? FROM Heroes WHERE windrun_id = ?
           AND NOT EXISTS (SELECT 1 FROM Abilities WHERE windrun_id = ?)
         ON CONFLICT(name) DO UPDATE SET windrun_id = excluded.windrun_id,
           display_name = COALESCE(Abilities.display_name, excluded.display_name),
           hero_id = excluded.hero_id, ability_order = excluded.ability_order,
           is_ultimate = excluded.is_ultimate
         WHERE Abilities.windrun_id IS NULL`,
        [
          skill.id,
          skill.name,
          skill.displayName,
          skill.slot,
          Number(skill.slot === 0),
          hero.id,
          skill.id,
        ],
      )
    }
  }
}

function resolveSnapshot(
  db: Database,
  snapshot: WindrunSnapshot,
  abilityNames: ReadonlyMap<number, string>,
) {
  const abilities = rows(db, 'SELECT ability_id, name, windrun_id FROM Abilities')
  const heroes = rows(db, 'SELECT hero_id, name, windrun_id FROM Heroes')
  const abilityByName = new Map(abilities.map((r) => [r.name, r]))
  const abilityById = new Map(
    abilities.filter((r) => typeof r.windrun_id === 'number').map((r) => [r.windrun_id, r]),
  )
  const heroById = new Map(
    heroes.filter((r) => typeof r.windrun_id === 'number').map((r) => [r.windrun_id, r]),
  )

  // Resolve the entire input before updating stats. A partial import would distort
  // the normalization population and silently drop valid Windrun entries.
  const resolved = snapshot.stats.map((stat) => {
    const hero = stat.abilityId < 0
    const row = hero
      ? heroById.get(-stat.abilityId)
      : (abilityById.get(stat.abilityId) ??
        abilityByName.get(abilityNames.get(stat.abilityId) ?? ''))
    if (!row || (row.windrun_id !== null && row.windrun_id !== Math.abs(stat.abilityId)))
      throw new Error(
        `Cannot map Windrun ${hero ? 'hero' : 'ability'} ${stat.abilityId}; update static metadata first`,
      )
    return { stat, hero, row }
  })
  const population = resolved.map(({ stat, hero, row }) => ({
    name: hero ? `hero:${row.name}` : String(row.name),
    winrate: stat.winrate,
    pickRate: stat.avgPickPosition,
    draftFrequency: stat.pickRate,
  }))
  if (new Set(population.map((row) => row.name)).size !== population.length) {
    throw new Error('Multiple Windrun IDs resolve to the same database entry')
  }
  const abilityCount = resolved.filter((r) => !r.hero).length
  const heroCount = resolved.length - abilityCount
  return { resolved, population, abilityCount, heroCount }
}

/** Refresh overall statistics only; keep user settings and unrelated data intact. */
export function importWindrunSnapshot(
  db: Database,
  snapshot: WindrunSnapshot,
  source: SnapshotImportSource,
  abilityNames: ReadonlyMap<number, string> = new Map(),
): { abilities: number; heroes: number; population: PriorityRow[] } {
  db.run('BEGIN TRANSACTION')
  try {
    // Keep legacy schema upgrades, new catalog rows and statistics atomic.
    for (const table of ['Abilities', 'Heroes']) {
      const columns = new Set(rows(db, `PRAGMA table_info(${table})`).map((r) => r.name))
      if (!columns.has('windrun_id')) db.run(`ALTER TABLE ${table} ADD COLUMN windrun_id INTEGER`)
      if (!columns.has('draft_frequency'))
        db.run(`ALTER TABLE ${table} ADD COLUMN draft_frequency REAL`)
    }
    addMissingDraftEntries(db, snapshot.stats)
    const { resolved, population, abilityCount, heroCount } = resolveSnapshot(
      db,
      snapshot,
      abilityNames,
    )
    for (const { stat, hero, row } of resolved) {
      db.run(
        `UPDATE ${hero ? 'Heroes' : 'Abilities'} SET winrate = ?, pick_rate = ?, draft_frequency = ?, windrun_id = ? WHERE ${hero ? 'hero_id' : 'ability_id'} = ?`,
        [
          stat.winrate,
          stat.avgPickPosition,
          stat.pickRate,
          Math.abs(stat.abilityId),
          row[hero ? 'hero_id' : 'ability_id'],
        ],
      )
    }
    const setMetadata = (key: string, value: string): void => {
      db.run(
        'INSERT INTO Metadata (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, value],
      )
    }
    setMetadata('windrun_priority_population', JSON.stringify(population))
    setMetadata('windrun_pool_appearances', JSON.stringify(windrunPoolAppearances(snapshot.stats)))
    setMetadata(
      'windrun_overall_snapshot',
      JSON.stringify({
        sourceKind: 'windrun-import',
        sourceFilename: source.filename,
        sourceSha256: source.sha256,
        sourceUpdatedAt: snapshot.updatedAt,
        importedAt: source.importedAt,
        patches: snapshot.patches,
        abilityCount,
        heroCount,
        populationCount: population.length,
      }),
    )
    // last_successful_scrape_date describes the full scrape (including
    // combinations/high-skill data), so importing overall data must not change it.
    db.run('COMMIT')
    return { abilities: abilityCount, heroes: heroCount, population }
  } catch (error) {
    db.run('ROLLBACK')
    throw error
  }
}
