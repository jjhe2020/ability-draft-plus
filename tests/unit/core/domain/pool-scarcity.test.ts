import { describe, expect, it, vi } from 'vitest'
import { summarizePoolScarcity } from '@core/domain/pool-scarcity'

// Two disjoint, valid 36+12 pools. Nine games offered the first pool and
// one game offered the second. Keep this arithmetic independent of tag edits.
vi.mock('@shared/pool-ability-tags', () => ({
  POOL_CATEGORIES: ['physicalCarry', 'control', 'spellAoe'],
  getPoolAbilityTags(name: string): string[] | undefined {
    const match = /^(std|ult)-(\d+)$/.exec(name)
    if (!match) return undefined
    const ult = match[1] === 'ult'
    const i = Number(match[2])
    const tags: string[] = []
    if (!ult && i < 4) tags.push('physicalCarry')
    if ((!ult && i < 20) || (ult && i < 4)) tags.push('control')
    if (ult && i < 10) tags.push('spellAoe')
    return tags
  },
}))

const names = (prefix: string, start: number, length: number) =>
  Array.from({ length }, (_, i) => `${prefix}-${start + i}`)
const common = [...names('std', 0, 36), ...names('ult', 0, 12)]
const rare = [...names('std', 36, 36), ...names('ult', 12, 12)]
const catalog = [...common, ...rare].map((name) => ({ name, isUltimate: name.startsWith('ult') }))
const appearances = new Map<string, number>([
  ...common.map((name) => [name, 9] as const),
  ...rare.map((name) => [name, 1] as const),
])

describe('whole-pool scarcity', () => {
  it('uses actual offers per game and counts overlapping tags and drafted skills once', () => {
    const picked = new Set(['std-0', 'ult-0'])
    const summary = summarizePoolScarcity([...common, 'ult-0'], picked, catalog, appearances)
    expect(summary).toMatchObject({
      recognized: 48,
      total: 48,
      baseline: 'windrun',
      categories: [
        { category: 'physicalCarry', count: 4, remaining: 3, mean: 3.6, status: 'typical' },
        { category: 'control', count: 24, remaining: 22, mean: 21.6, status: 'typical' },
        { category: 'spellAoe', count: 10, remaining: 9, mean: 9, status: 'typical' },
      ],
    })
  })

  it('compares all 48 slots independently of how many players have already drafted', () => {
    const pool = [...names('std', 0, 3), ...names('std', 36, 33), ...names('ult', 12, 12)]
    const picked = new Set(pool.slice(0, 3))
    const summary = summarizePoolScarcity(
      pool.filter((name) => !picked.has(name)),
      picked,
      catalog,
    )
    expect(summary.baseline).toBe('theoretical')
    expect(summary.categories[1]).toEqual({
      category: 'control',
      count: 3,
      remaining: 0,
      mean: 12,
      status: 'scarce',
    })
    expect(summary.categories[2]).toMatchObject({ count: 0, mean: 5, status: 'scarce' })
    expect(summarizePoolScarcity(common, new Set(), catalog).categories[1].status).toBe('abundant')
  })

  it('weights standard and ultimate catalogs by their board slots for the theoretical mean', () => {
    const fewerUlts = catalog.filter(({ name }) => !rare.slice(36).includes(name))
    const summary = summarizePoolScarcity(common, new Set(), fewerUlts)
    expect(summary.categories.map((c) => c.mean)).toEqual([2, 14, 10])
  })

  it('treats unidentified and untagged slots as unknown, and only gives robust verdicts', () => {
    const pool = [...rare.slice(0, 30), ...rare.slice(36), 'new-name', null, null]
    const partial = summarizePoolScarcity(pool, new Set(['std-0']), catalog)
    expect(partial.recognized).toBe(43)
    expect(partial.categories[0]).toMatchObject({ count: 1, remaining: 0, status: 'uncertain' })
    expect(partial.categories[1]).toMatchObject({ count: 1, remaining: 0, status: 'scarce' })
    expect(
      summarizePoolScarcity([], new Set(), catalog).categories.every(
        (c) => c.status === 'uncertain',
      ),
    ).toBe(true)
  })

  it('ignores an off-pool pick read once every slot is known', () => {
    const summary = summarizePoolScarcity(rare, new Set(['std-0']), catalog)
    expect(summary.recognized).toBe(48)
    expect(summary.categories.every((row) => row.count === 0 && row.remaining === 0)).toBe(true)
  })

  it('falls back on incomplete, corrupted or mismatched offer data', () => {
    for (const replacement of [-1, NaN, 9.5, 8, 57]) {
      const corrupted = new Map(appearances)
      corrupted.set('std-0', replacement)
      expect(summarizePoolScarcity(common, new Set(), catalog, corrupted).baseline).toBe(
        'theoretical',
      )
    }
    const stale = new Map(appearances)
    stale.delete('ult-0')
    stale.set('retired', 9)
    expect(summarizePoolScarcity(common, new Set(), catalog, stale).categories[0].mean).toBe(2)
  })

  it('returns counts without a verdict when the catalog is incomplete or has new untagged abilities', () => {
    for (const incomplete of [catalog.slice(0, 40), [...catalog, { name: 'new-name', isUltimate: true }]]) {
      const summary = summarizePoolScarcity(common, new Set(), incomplete)
      expect(summary.categories[1]).toMatchObject({ count: 24, mean: null, status: 'uncertain' })
    }
    expect(summarizePoolScarcity(common, new Set(), []).recognized).toBe(0)
    // A retired classifier label must not occupy the 48th slot before a valid pick can fill it.
    const staleTile = [...rare.slice(0, -1), 'std-999']
    expect(summarizePoolScarcity(staleTile, new Set(['std-0']), catalog).categories[1])
      .toMatchObject({ count: 1, remaining: 0 })
  })
})
