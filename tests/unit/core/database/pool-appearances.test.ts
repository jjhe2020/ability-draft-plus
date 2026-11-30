import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import { drizzle } from 'drizzle-orm/sql-js'
import { createAbilityRepository } from '@core/database/repositories/ability-repository'
import {
  createMetadataRepository,
  type MetadataRepository,
} from '@core/database/repositories/metadata-repository'
import { summarizePoolScarcity } from '@core/domain/pool-scarcity'
import {
  importWindrunSnapshot,
  validateWindrunSnapshot,
  windrunPoolAppearances,
} from '@core/scraper/windrun-snapshot-import'
import type { AbilityDetail } from '@shared/types'
import bundledSnapshot from '../../../../sites/ggxgg-ranking/source-data/windrun-abilities.json'

const seed = readFileSync(new URL('../../../../resources/dota_ad_data.db', import.meta.url))
const source = {
  filename: 'abilities.json',
  sha256: 'b'.repeat(64),
  importedAt: '2026-10-16T09:00:00Z',
}

describe('Windrun pool appearance storage', () => {
  let SQL: SqlJsStatic
  let sqlite: Database
  let catalog: AbilityDetail[]
  let metadata: MetadataRepository
  beforeAll(async () => {
    SQL = await initSqlJs()
  })
  beforeEach(() => {
    sqlite = new SQL.Database(Uint8Array.from(seed))
    const db = drizzle(sqlite)
    catalog = createAbilityRepository(db).getAll()
    metadata = createMetadataRepository(db)
  })
  afterEach(() => sqlite.close())

  it('recovers complete offer counts by internal name for the pre-feature bundled seed', () => {
    const offers = metadata.getPoolAppearances(catalog)
    expect(offers?.size).toBe(513)
    expect([...offers!.keys()].sort()).toEqual(catalog.map(({ name }) => name).sort())
    expect([...offers!.values()].reduce((sum, n) => sum + n, 0)).toBe(332_889 * 48)
    const byId = new Map(bundledSnapshot.data.abilityStats.map((row) => [row.abilityId, row]))
    for (const ability of catalog) {
      const sourceRow = byId.get(ability.windrunId!)!
      expect(offers!.get(ability.name)).toBe(sourceRow.numPicks + sourceRow.ignored)
    }
    const summary = summarizePoolScarcity([], new Set(), catalog, offers)
    expect(summary.baseline).toBe('windrun')
    expect(summary.categories.every(({ mean }) => mean !== null && mean > 0)).toBe(true)
  })

  it('applies a saved edit to the marks, current pool and Windrun mean, and can restore the default', () => {
    const ability = 'sven_storm_bolt'
    const appearances = metadata.getPoolAppearances(catalog)!
    const summary = () =>
      summarizePoolScarcity([ability], new Set(), catalog, appearances, metadata.getPoolTagOverrides())
    const original = summary()
    metadata.setPoolTags(ability, [])
    expect(metadata.getPoolTagOverrides()[ability]).toEqual([])
    expect(summary().categories.map((row) => row.count)).toEqual([0, 0, 0])

    metadata.setPoolTags(ability, ['spellAoe', 'physicalCarry', 'spellAoe'])
    const saved = sqlite.export()
    sqlite.close()
    sqlite = new SQL.Database(saved)
    metadata = createMetadataRepository(drizzle(sqlite))
    expect(metadata.getPoolTagOverrides()).toEqual({ [ability]: ['physicalCarry', 'spellAoe'] })
    const changed = summary()
    expect(changed.categories.map((row) => row.remaining)).toEqual([1, 0, 1])
    const expectedChange = appearances.get(ability)! / 332_889
    expect(changed.categories[0].mean! - original.categories[0].mean!).toBeCloseTo(expectedChange, 9)
    expect(original.categories[1].mean! - changed.categories[1].mean!).toBeCloseTo(expectedChange, 9)
    expect(changed.categories[2].mean).toBe(original.categories[2].mean)
    metadata.setPoolTags(ability, null)
    expect(metadata.getPoolTagOverrides()).toEqual({})
    expect(summary()).toEqual(original)
  })

  it('uses the new import and drops its predecessor when the next import lacks ignored counts', () => {
    const refreshed = validateWindrunSnapshot(structuredClone(bundledSnapshot))
    const swipes = refreshed.stats.find((row) => row.abilityId === 5359)!
    const donor = refreshed.stats.find(
      (row) => row.abilityId > 0 && row !== swipes && (row.ignored ?? 0) > 1,
    )!
    swipes.ignored! += 1
    donor.ignored! -= 1
    for (const row of [swipes, donor]) row.pickRate = row.numPicks / (row.numPicks + row.ignored!)
    importWindrunSnapshot(sqlite, refreshed, source)
    expect(metadata.getPoolAppearances(catalog)?.get('ursa_fury_swipes')).toBe(
      swipes.numPicks + swipes.ignored!,
    )
    expect(JSON.parse(metadata.get('windrun_overall_snapshot')!).sourceSha256).toBe(source.sha256)

    delete donor.ignored
    importWindrunSnapshot(sqlite, refreshed, source)
    const offers = metadata.getPoolAppearances(catalog)
    expect(offers).toBeUndefined()
    expect(summarizePoolScarcity([], new Set(), catalog, offers).baseline).toBe('theoretical')
  })

  it('cannot reuse bundled counts with a mismatched catalog, an unknown snapshot or invalid metadata', () => {
    expect(metadata.getPoolAppearances(catalog.slice(1))).toBeUndefined()
    const unmatchedId = catalog.map((ability, i) =>
      i === 0 ? { ...ability, windrunId: 999_999 } : ability,
    )
    expect(metadata.getPoolAppearances(unmatchedId)).toBeUndefined()
    metadata.set('windrun_overall_snapshot', JSON.stringify({ sourceSha256: source.sha256 }))
    expect(metadata.getPoolAppearances(catalog)).toBeUndefined()
    metadata.set('windrun_pool_appearances', 'invalid')
    expect(metadata.getPoolAppearances(catalog)).toBeUndefined()
  })

  it('checks ability offer totals against model offers and rejects corrupt ignored counts', () => {
    const valid = bundledSnapshot.data.abilityStats
    const model = valid.find((row) => row.abilityId < 0)!
    const partialModels = valid.map((row) =>
      row === model ? { ...row, ignored: row.ignored + 1 } : row,
    )
    expect(windrunPoolAppearances(partialModels)).toBeNull()
    for (const ignored of [-1, 0.5, NaN, undefined]) {
      expect(windrunPoolAppearances([{ ...valid[0], ignored }, ...valid.slice(1)])).toBeNull()
    }
  })
})
