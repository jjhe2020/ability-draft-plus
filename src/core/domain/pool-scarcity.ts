import {
  getPoolAbilityTags,
  POOL_CATEGORIES,
  type PoolCategory,
  type PoolTagOverrides,
} from '@shared/pool-ability-tags'

const STANDARD_SLOTS = 36
const ULTIMATE_SLOTS = 12
const TOTAL_SLOTS = STANDARD_SLOTS + ULTIMATE_SLOTS

export interface PoolCategoryScarcity {
  category: PoolCategory
  /** Confirmed in the full pool. A lower bound while some slots are unidentified. */
  count: number
  /** Confirmed pool entries that have not been detected in a selected box. */
  remaining: number
  mean: number | null
  status: 'scarce' | 'typical' | 'abundant' | 'uncertain'
}

export interface PoolScarcitySummary {
  recognized: number
  total: number
  baseline: 'windrun' | 'theoretical'
  categories: PoolCategoryScarcity[]
}

interface CatalogAbility {
  name: string
  isUltimate: boolean
}

/** A complete Windrun snapshot has exactly 48 ability offers per draft. */
function windrunDraftCount(
  catalog: readonly CatalogAbility[],
  appearances: ReadonlyMap<string, number> | undefined,
): number | null {
  if (!appearances?.size || appearances.size !== catalog.length) return null
  let total = 0
  let mostOffered = 0
  for (const { name } of catalog) {
    const offers = appearances.get(name)
    if (offers === undefined || !Number.isSafeInteger(offers) || offers < 0) return null
    total += offers
    mostOffered = Math.max(mostOffered, offers)
  }
  const drafts = total / TOTAL_SLOTS
  return Number.isSafeInteger(total) &&
    Number.isInteger(drafts) &&
    drafts > 0 &&
    mostOffered <= drafts
    ? drafts
    : null
}

// This is a draft-timing heuristic. Aggregate offer counts establish a mean
// but do not tell us the match-to-match variance of a category.
function scarcityAt(count: number, mean: number): PoolCategoryScarcity['status'] {
  const gap = Math.max(2, mean * 0.3)
  if (count <= mean - gap) return 'scarce'
  if (count >= mean + gap) return 'abundant'
  return 'typical'
}

export function summarizePoolScarcity(
  poolNames: Iterable<string | null>,
  pickedNames: ReadonlySet<string>,
  catalog: readonly CatalogAbility[],
  appearances?: ReadonlyMap<string, number>,
  tagOverrides?: PoolTagOverrides,
): PoolScarcitySummary {
  // A selected box may resolve a missing initial slot. Once the entire pool is
  // identified, a conflicting pick read cannot introduce a 49th ability.
  // The overlay treats predictions absent from the active DB as unreadable,
  // even when the recognizer still knows the ability from an earlier patch.
  const activeNames = new Set(catalog.map((ability) => ability.name))
  const pool = new Set<string>()
  for (const names of [poolNames, pickedNames]) {
    for (const name of names) {
      if (pool.size === TOTAL_SLOTS) break
      if (name && activeNames.has(name)) pool.add(name)
    }
  }
  const identified = [...pool].flatMap((name) => {
    const tags = getPoolAbilityTags(name, tagOverrides)
    return tags ? [{ tags, picked: pickedNames.has(name) }] : []
  })
  const missing = TOTAL_SLOTS - identified.length
  const catalogTags = catalog.map(({ name, isUltimate }) => ({
    tags: getPoolAbilityTags(name, tagOverrides),
    isUltimate,
    offers: appearances?.get(name) ?? 0,
  }))
  const drafts = windrunDraftCount(catalog, appearances)
  const ultimates = catalogTags.filter((entry) => entry.isUltimate).length
  const standards = catalogTags.length - ultimates
  // A new, unreviewed ability cannot be quietly counted as "no category".
  const fullyTagged = catalogTags.every((entry) => entry.tags !== undefined)
  const canModel = standards >= STANDARD_SLOTS && ultimates >= ULTIMATE_SLOTS
  const categories = POOL_CATEGORIES.map((category): PoolCategoryScarcity => {
    const inPool = identified.filter((entry) => entry.tags.includes(category))
    const inCatalog = catalogTags.filter((entry) => entry.tags?.includes(category))
    let mean: number | null = null
    if (fullyTagged && drafts !== null) {
      mean = inCatalog.reduce((sum, entry) => sum + entry.offers, 0) / drafts
    } else if (fullyTagged && canModel) {
      const taggedUlts = inCatalog.filter((entry) => entry.isUltimate).length
      mean =
        (STANDARD_SLOTS * (inCatalog.length - taggedUlts)) / standards +
        (ULTIMATE_SLOTS * taggedUlts) / ultimates
    }
    const count = inPool.length
    const lowest = mean === null ? 'uncertain' : scarcityAt(count, mean)
    const highest = mean === null ? 'uncertain' : scarcityAt(count + missing, mean)
    return {
      category,
      count,
      remaining: inPool.filter((entry) => !entry.picked).length,
      mean,
      status: lowest === highest ? lowest : 'uncertain',
    }
  })
  return {
    recognized: identified.length,
    total: TOTAL_SLOTS,
    baseline: drafts === null ? 'theoretical' : 'windrun',
    categories,
  }
}
