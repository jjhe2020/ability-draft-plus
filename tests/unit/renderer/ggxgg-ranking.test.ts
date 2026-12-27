import { describe, expect, it } from 'vitest'
import { DEFAULT_ABILITY_PRIORITY, type PriorityRow } from '@shared/ability-priority'
import type { AbilityDetail, Hero } from '@shared/types'
import {
  buildGgxggRanking,
  DEFAULT_RANKING_SORT,
  selectRankingRows,
} from '../../../src/renderer/control-panel/src/lib/ggxgg-ranking'
import reference from '../../fixtures/ggxgg-reference.json'

const hero: Hero = {
  heroId: 3,
  windrunId: 33,
  name: 'enigma',
  displayName: 'Enigma',
  winrate: 0.5,
  highSkillWinrate: 0.57,
  pickRate: 10,
  hsPickRate: 6,
  draftFrequency: 0.3,
}
const base: AbilityDetail = {
  abilityId: 3,
  name: 'enigma_black_hole',
  displayName: 'Black Hole',
  heroId: hero.heroId,
  winrate: 0.8,
  highSkillWinrate: 0.6,
  pickRate: 15,
  hsPickRate: 8,
  draftFrequency: 0.5,
  isUltimate: true,
  abilityOrder: 0,
}
const spell: AbilityDetail = {
  ...base,
  abilityId: 4,
  name: 'enigma_malefice',
  displayName: 'Malefice',
  winrate: 0.45,
  highSkillWinrate: null,
  pickRate: 5,
  isUltimate: false,
}
const source = {
  population: null,
  abilities: [base, spell],
  heroes: [hero],
  config: { ...DEFAULT_ABILITY_PRIORITY, formula: 'avgPick' },
  overrides: {},
  language: 'zh-CN',
}
const filter = { query: '', kind: 'all', category: null, sort: DEFAULT_RANKING_SORT } as const

describe('desktop GGXGG ranking', () => {
  it('matches all workbook priorities and ranks using the original mixed population', () => {
    const key = (id: number) => (id < 0 ? `hero:${-id}` : `skill_${id}`)
    const population: PriorityRow[] = reference.rows.map(
      ([id, winrate, pickRate, draftFrequency]) => ({
        name: key(id),
        winrate,
        pickRate,
        draftFrequency,
      }),
    )
    const ranked = buildGgxggRanking({ ...source, config: DEFAULT_ABILITY_PRIORITY, population })
    const expected = [...reference.rows].sort((a, b) => a[4] - b[4])
    expect(ranked).toHaveLength(expected.length)
    expect(ranked.filter((row) => row.kind === 'hero')).toHaveLength(127)
    for (const [index, entry] of ranked.entries()) {
      expect(entry.priority).toBeCloseTo(expected[index][4], 6)
      expect(entry.key).toBe(key(expected[index][0]))
      expect(entry.rank).toBe(index + 1)
    }
  })

  it('joins a snapshot to local high-skill data by name and ignores stale catalog rows', () => {
    const population = [
      { name: 'hero:enigma', winrate: 0.63, pickRate: 40, draftFrequency: 0.3 },
      { name: base.name, winrate: 0.57, pickRate: 2, draftFrequency: 0.99 },
    ]
    const result = buildGgxggRanking({ ...source, population })
    expect(result).toHaveLength(2)
    expect(result[0]).toMatchObject({
      rank: 1,
      kind: 'ultimate',
      displayName: '黑洞',
      owner: '谜团',
      winrate: 0.57,
      highSkillWinrate: 0.6,
      pickRate: 2,
      tags: ['control', 'spellAoe'],
    })
    expect(result[0].priority).toBeCloseTo(2)
    expect(result[1]).toMatchObject({
      rank: 2,
      kind: 'hero',
      displayName: '谜团',
      highSkillWinrate: 0.57,
      tags: [],
    })
    expect(result[1].priority).toBeCloseTo(40)
  })

  it('falls back to both catalog tables, applies saved formulas in either mode, and separates identical internal names', () => {
    const sharedName = { ...hero, name: base.name }
    const normal = buildGgxggRanking({ ...source, heroes: [sharedName] })
    expect(normal.map((r) => r.key)).toEqual([spell.name, `hero:${base.name}`, base.name])
    for (const mode of ['standard', 'custom'] as const) {
      const result = buildGgxggRanking({
        ...source,
        config: { ...source.config, formula: '-avgPick', mode },
      })
      expect(result.map((r) => r.key)).toEqual([base.name, 'hero:enigma', spell.name])
    }
    expect(() =>
      buildGgxggRanking({ ...source, config: { ...source.config, formula: '1/(avgPick-10)' } }),
    ).toThrow()
  })

  it('keeps the original mixed ranks when searching, filtering and sorting', () => {
    const rows = buildGgxggRanking(source)
    const ranks = (input: Partial<Parameters<typeof selectRankingRows>[1]>) =>
      selectRankingRows(rows, { ...filter, ...input }).map((r) => r.rank)
    expect(ranks({ kind: 'hero' })).toEqual([2])
    expect(ranks({ kind: 'ability' })).toEqual([1])
    expect(ranks({ kind: 'ultimate' })).toEqual([3])
    expect(ranks({ query: '  bLaCk HoLe ' })).toEqual([3])
    expect(ranks({ query: '谜团' })).toEqual([1, 2, 3])
    expect(ranks({ category: 'spellAoe' })).toEqual([3])
    expect(ranks({ sort: { metric: 'winrate', direction: 'desc' } })).toEqual([3, 2, 1])
    expect(ranks({ sort: { metric: 'pickRate', direction: 'desc' } })).toEqual([3, 2, 1])
    expect(ranks({ sort: { metric: 'highSkillWinrate', direction: 'desc' } })).toEqual([3, 2, 1])
    expect(ranks({ sort: { metric: 'highSkillWinrate', direction: 'asc' } })).toEqual([2, 3, 1])
    expect(ranks({ query: 'no matches' })).toEqual([])
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3])
  })

  it('honors replaced and cleared tags and lets a Chinese search find an English label', () => {
    const rows = buildGgxggRanking({
      ...source,
      language: 'en',
      overrides: { [base.name]: [], [spell.name]: ['physicalCarry', 'spellAoe'] },
    })
    const [match] = selectRankingRows(rows, { ...filter, query: '黑洞' })
    expect(match).toMatchObject({ displayName: 'Black Hole', tags: [] })
    expect(
      selectRankingRows(rows, { ...filter, category: 'physicalCarry' }).map((r) => r.name),
    ).toEqual([spell.name])
    expect(selectRankingRows(rows, { ...filter, category: 'control' })).toHaveLength(0)
  })

  it('does not rank invalid samples, keeps real zeroes and sorts missing positions last', () => {
    const entries = buildGgxggRanking({
      ...source,
      abilities: [{ ...base, draftFrequency: null, highSkillWinrate: 0 }, spell],
    })
    expect(entries.at(-1)).toMatchObject({ rank: null, priority: null, highSkillWinrate: 0 })
    expect(
      selectRankingRows(entries, {
        ...filter,
        sort: { metric: 'priority', direction: 'desc' },
      }).map((r) => r.rank),
    ).toEqual([2, 1, null])
    expect(buildGgxggRanking({ ...source, population: [] })).toEqual([])
  })
})
