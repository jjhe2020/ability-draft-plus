import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import initSqlJs from 'sql.js'
import { describe, expect, it } from 'vitest'
import { getPoolAbilityTags } from '@shared/pool-ability-tags'

describe('pool category catalog', () => {
  it('classifies every bundled draft skill and every recognizer label', async () => {
    const resources = join(__dirname, '../../../resources')
    const labels: string[] = JSON.parse(
      readFileSync(join(resources, 'model/class_names.json'), 'utf8'),
    )
    const SQL = await initSqlJs()
    const db = new SQL.Database(readFileSync(join(resources, 'dota_ad_data.db')))
    try {
      const names = db.exec('SELECT name FROM Abilities')[0].values.map(([name]) => String(name))
      const uncovered = [...new Set([...names, ...labels])].filter(
        (name) => getPoolAbilityTags(name) === undefined,
      )
      expect(uncovered).toEqual([])
    } finally {
      db.close()
    }
  })

  it('separates physical cleave, area stuns, and single-target magic damage', () => {
    expect(getPoolAbilityTags('sven_great_cleave')).toEqual(['physicalCarry'])
    expect(getPoolAbilityTags('sven_storm_bolt')).toEqual(['control', 'spellAoe'])
    expect(getPoolAbilityTags('lion_voodoo')).toEqual(['control'])
    expect(getPoolAbilityTags('lina_dragon_slave')).toEqual(['spellAoe'])
    expect(getPoolAbilityTags('lina_laguna_blade')).toEqual([])
    expect(getPoolAbilityTags('unknown_future_skill')).toBeUndefined()
  })
})
