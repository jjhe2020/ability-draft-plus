import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import initSqlJs from 'sql.js'

const paths = vi.hoisted(() => ({ directory: '' }))

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => paths.directory,
    getPath: () => paths.directory,
  },
}))

vi.mock('electron-log/main', () => ({
  default: {
    scope: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
  },
}))

import {
  createDatabaseService,
  type DatabaseService,
} from '../../../../src/main/services/database-service'
import { SCHEMA_SQL } from '../../../../src/core/database/schema'
import type { WindrunSnapshot } from '../../../../src/core/scraper/windrun-snapshot-import'
import { DB_FILE_NAME } from '../../../../src/shared/constants/database'

describe('DatabaseService', () => {
  let service: DatabaseService

  beforeEach(async () => {
    paths.directory = mkdtempSync(join(tmpdir(), 'ability-draft-plus-reload-'))
    service = createDatabaseService()
    await service.initialize()
  })

  afterEach(() => {
    service.close()
    const databasePath = join(paths.directory, DB_FILE_NAME)
    if (existsSync(databasePath)) unlinkSync(databasePath)
    rmdirSync(paths.directory)
  })

  it('starts a fresh bundled installation in Chinese and preserves an existing user language', async () => {
    service.close()
    unlinkSync(join(paths.directory, DB_FILE_NAME))
    const resources = join(paths.directory, 'resources')
    mkdirSync(resources)
    const SQL = await initSqlJs()
    const seed = new SQL.Database()
    seed.run(SCHEMA_SQL)
    seed.run("INSERT INTO Metadata (key, value) VALUES ('language', 'en')")
    const seedPath = join(resources, DB_FILE_NAME)
    writeFileSync(seedPath, seed.export())
    seed.close()
    try {
      service = createDatabaseService()
      await service.initialize()
      expect(service.isFirstRun()).toBe(true)
      expect(service.metadata.getSettings().language).toBe('zh-CN')
      service.metadata.setSettings({ language: 'en' })
      service.close()
      service = createDatabaseService()
      await service.initialize()
      expect(service.isFirstRun()).toBe(false)
      expect(service.metadata.getSettings().language).toBe('en')
    } finally {
      unlinkSync(seedPath)
      rmdirSync(resources)
    }
  })

  it('migrates a pre-frequency backup before recreating repositories and preserves data', async () => {
    const SQL = await initSqlJs()
    const oldDatabase = new SQL.Database()
    // A 3.2 backup has the current tables but predates the new frequency columns.
    oldDatabase.run(SCHEMA_SQL.replaceAll('draft_frequency REAL,', ''))
    oldDatabase.run(`INSERT INTO Heroes (name, display_name, winrate, pick_rate, windrun_id)
      VALUES ('ursa', 'Ursa', 0.52, 4.5, 70)`)
    oldDatabase.run(`INSERT INTO Abilities (name, display_name, hero_id, winrate, pick_rate)
      VALUES ('ursa_fury_swipes', 'Fury Swipes', 1, 0.55, 2.6)`)
    const backup = oldDatabase.export()
    oldDatabase.close()

    service.reload(backup)

    expect(service.heroes.getAll()).toHaveLength(1)
    expect(service.heroes.getById(1)).toMatchObject({
      name: 'ursa',
      winrate: 0.52,
      pickRate: 4.5,
      draftFrequency: null,
    })
    expect(service.abilities.getAll()[0]).toMatchObject({
      name: 'ursa_fury_swipes',
      winrate: 0.55,
      pickRate: 2.6,
      draftFrequency: null,
    })

    service.persist()
    service.close()
    service = createDatabaseService()
    await service.initialize()
    expect(
      service.abilities.getDetails(['ursa_fury_swipes']).get('ursa_fury_swipes'),
    ).toMatchObject({ draftFrequency: null, pickRate: 2.6 })
  })

  it('creates tables and migrates a much older backup through the same reload path', async () => {
    const SQL = await initSqlJs()
    const oldDatabase = new SQL.Database()
    oldDatabase.run(`CREATE TABLE Heroes (
      hero_id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL,
      display_name TEXT, winrate REAL, windrun_id INTEGER);
      CREATE TABLE Abilities (
      ability_id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL,
      display_name TEXT, hero_id INTEGER, winrate REAL);
      INSERT INTO Heroes (name, winrate) VALUES ('ursa', 0.52);
      INSERT INTO Abilities (name, hero_id, winrate) VALUES ('ursa_fury_swipes', 1, 0.55);`)
    const backup = oldDatabase.export()
    oldDatabase.close()

    service.reload(backup)

    expect(service.heroes.getAll()[0]).toMatchObject({ name: 'ursa', draftFrequency: null })
    expect(service.abilities.getAll()[0]).toMatchObject({
      name: 'ursa_fury_swipes',
      draftFrequency: null,
      highSkillWinrate: null,
      pickRate: null,
    })
    expect(service.metadata.getSettings().abilityPriority.mode).toBe('custom')
    expect(service.playerStats.getAbilityStatsByName().size).toBe(0)
  })

  it('imports and saves Windrun statistics for an older database using bundled ability IDs', async () => {
    const resources = join(paths.directory, 'resources')
    mkdirSync(resources)
    const seedPath = join(resources, DB_FILE_NAME)
    const SQL = await initSqlJs()
    const seed = new SQL.Database()
    seed.run(SCHEMA_SQL)
    seed.run("INSERT INTO Abilities (name, windrun_id) VALUES ('ursa_fury_swipes', 5359)")
    const seedBytes = Buffer.from(seed.export())
    writeFileSync(seedPath, seedBytes)
    seed.close()

    try {
      const oldDatabase = new SQL.Database()
      oldDatabase.run(SCHEMA_SQL)
      oldDatabase.run('ALTER TABLE Abilities DROP COLUMN windrun_id')
      oldDatabase.run(`INSERT INTO Heroes (name, windrun_id, winrate) VALUES ('ursa', 70, 0.48);
        INSERT INTO Abilities (name, hero_id, winrate, high_skill_winrate)
        VALUES ('ursa_fury_swipes', 1, 0.52, 0.65);`)
      service.reload(oldDatabase.export())
      oldDatabase.close()
      service.metadata.setSettings({ language: 'en' })
      service.metadata.setLastScrapeDate('2026-10-01T00:00:00Z')

      const stat = {
        abilityId: 5359,
        winrate: 0.55,
        avgPickPosition: 2.4,
        pickRate: 0.99,
        numPicks: 100,
        wins: 55,
      }
      const snapshot: WindrunSnapshot = {
        stats: [stat, { ...stat, abilityId: -70 }],
        patches: ['7.41f'],
        updatedAt: '2026-11-11T11:12:16.563Z',
      }
      const source = {
        filename: 'abilities.json',
        sha256: 'a'.repeat(64),
        importedAt: '2026-11-11T12:00:00.000Z',
      }

      expect(service.importWindrunSnapshot(snapshot, source)).toMatchObject({
        abilities: 1,
        heroes: 1,
      })

      const databasePath = service.getDbPath()
      const importedBytes = readFileSync(databasePath)
      service.reload(Uint8Array.from(importedBytes))
      const getAbility = () =>
        service.abilities.getDetails(['ursa_fury_swipes']).get('ursa_fury_swipes')
      expect(getAbility()).toMatchObject({
        winrate: 0.55,
        highSkillWinrate: 0.65,
        pickRate: 2.4,
        draftFrequency: 0.99,
      })
      expect(service.heroes.getById(1)).toMatchObject({ winrate: 0.55 })
      expect(service.metadata.getSettings().language).toBe('en')
      expect(service.metadata.getLastScrapeDate()).toBe('2026-10-01T00:00:00Z')

      const unmapped: WindrunSnapshot = {
        ...snapshot,
        stats: [
          { ...stat, winrate: 0.6, wins: 60 },
          { ...stat, abilityId: 999999 },
        ],
      }
      expect(() => service.importWindrunSnapshot(unmapped, source)).toThrow('999999')
      expect(getAbility()?.winrate).toBe(0.55)
      expect(readFileSync(databasePath)).toEqual(importedBytes)
      expect(readFileSync(seedPath)).toEqual(seedBytes)
    } finally {
      unlinkSync(seedPath)
      rmdirSync(resources)
    }
  })
})
