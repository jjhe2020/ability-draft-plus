import {
  calculateAbilityPriorities,
  type AbilityPrioritySettings,
  type PriorityRow,
} from '@shared/ability-priority'
import { localizeAbilityName, localizeHeroName } from '@shared/localization/dota-names'
import {
  getPoolAbilityTags,
  type PoolCategory,
  type PoolTagOverrides,
} from '@shared/pool-ability-tags'
import type { AbilityDetail, Hero } from '@shared/types'

export type RankingKind = 'ability' | 'ultimate' | 'hero'
export type RankingMetric = 'priority' | 'winrate' | 'highSkillWinrate' | 'pickRate'
export interface RankingSort {
  metric: RankingMetric
  direction: 'asc' | 'desc'
}

export interface RankingRow {
  key: string
  name: string
  displayName: string
  englishName: string
  owner: string | null
  kind: RankingKind
  ability?: AbilityDetail
  tags: readonly PoolCategory[]
  searchText: string
  rank: number | null
  priority: number | null
  winrate: number | null
  highSkillWinrate: number | null
  pickRate: number | null
}

interface RankingSource {
  population: PriorityRow[] | null
  abilities: AbilityDetail[]
  heroes: Hero[]
  config: AbilityPrioritySettings
  overrides: PoolTagOverrides
  language: string
}

function numeric(value: number | null | undefined): number | null {
  // Some older databases store numeric columns as text.
  if (value == null || String(value).trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** Use the same full population as the overlay. The catalog can contain stale
 * rows from previous patches, and a scrape can include new IDs before their
 * display metadata is available. Neither should change the formula's input. */
export function buildGgxggRanking({
  population,
  abilities,
  heroes,
  config,
  overrides,
  language,
}: RankingSource): RankingRow[] {
  const abilityByName = new Map(abilities.map((ability) => [ability.name, ability]))
  const heroByName = new Map(heroes.map((hero) => [hero.name, hero]))
  const heroById = new Map(heroes.map((hero) => [hero.heroId, hero]))
  const rows = population ?? [
    ...abilities,
    ...heroes.map((hero) => ({ ...hero, name: `hero:${hero.name}` })),
  ]
  const { priorities } = calculateAbilityPriorities(rows, config)
  const ranked = rows.map((row): RankingRow => {
    const isHero = row.name.startsWith('hero:')
    const name = isHero ? row.name.slice(5) : row.name
    const ability = isHero ? undefined : abilityByName.get(name)
    const item = isHero ? heroByName.get(name) : ability
    const owner = ability && heroById.get(ability.heroId)
    const englishName = item?.displayName ?? name
    const localize = isHero ? localizeHeroName : localizeAbilityName
    const displayName = item ? localize(name, englishName, language) : name
    const ownerName = owner ? localizeHeroName(owner.name, owner.displayName, language) : null
    const searchText = [
      displayName,
      englishName,
      name,
      ownerName,
      owner?.displayName,
      owner?.name,
      localize(name, englishName, 'zh-CN'),
      owner && localizeHeroName(owner.name, owner.displayName, 'zh-CN'),
    ]
      .join('\n')
      .toLowerCase()
    return {
      key: row.name,
      name,
      displayName,
      englishName,
      owner: ownerName,
      ability,
      kind: isHero ? 'hero' : ability?.isUltimate ? 'ultimate' : 'ability',
      tags: isHero ? [] : (getPoolAbilityTags(name, overrides) ?? []),
      searchText,
      rank: null,
      priority: priorities.get(row.name) ?? null,
      winrate: numeric(row.winrate),
      highSkillWinrate: numeric(item?.highSkillWinrate),
      pickRate: numeric(row.pickRate),
    }
  })
  ranked.sort(
    (a, b) => (a.priority ?? Infinity) - (b.priority ?? Infinity) || a.key.localeCompare(b.key),
  )
  ranked.forEach((row, index) => {
    if (row.priority !== null) row.rank = index + 1
  })
  return ranked
}

export const DEFAULT_RANKING_SORT: RankingSort = { metric: 'priority', direction: 'asc' }

export function selectRankingRows(
  ranked: readonly RankingRow[],
  {
    query,
    kind,
    category,
    sort,
  }: {
    query: string
    kind: RankingKind | 'all'
    category: PoolCategory | null
    sort: RankingSort
  },
): RankingRow[] {
  const term = query.trim().toLowerCase()
  const filtered = ranked.filter(
    (row) =>
      (kind === 'all' || row.kind === kind) &&
      (!category || row.tags.includes(category)) &&
      (!term || row.searchText.includes(term)),
  )
  if (sort.metric === 'priority' && sort.direction === 'asc') return filtered
  // Stable sort keeps the overall GGXGG order on ties. Missing values always
  // come last, even when sorting by highest win rate first.
  return filtered.sort((a, b) => {
    const left = a[sort.metric]
    const right = b[sort.metric]
    if (left === null || right === null) return Number(left === null) - Number(right === null)
    return sort.direction === 'asc' ? left - right : right - left
  })
}
