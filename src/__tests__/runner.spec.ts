import { afterEach, describe, expect, it, jest } from '@jest/globals'
import { Db } from 'mongodb'
import { IMongoMigration } from '../adapter.js'
import { MongoMigrationRunner, MongoMigrationRunnerConfig } from '../runner.js'

type AnyMock = jest.Mock<(...args: any[]) => any>
type ChangelogMock = {
  findOne: AnyMock
  insertOne: AnyMock
  deleteOne: AnyMock
  find: AnyMock
}

function createMigration(version: string, events: string[] = []): IMongoMigration {
  return {
    version,
    up: jest.fn(async () => { events.push(`up:${version}`) }),
    down: jest.fn(async () => { events.push(`down:${version}`) })
  }
}

function createRunner(changelog: ChangelogMock, migrations: IMongoMigration[] = []) {
  const config: MongoMigrationRunnerConfig = {
    uri: 'mongodb://localhost:27017/test',
    dbName: 'test',
    changelogCollection: 'migration-changelog',
    migrationsPath: '/tmp/migrations',
    migrations
  }
  const runner = new MongoMigrationRunner(config)
  const db = { collection: jest.fn(() => changelog) } as unknown as Db
  jest.spyOn(runner as any, 'connect').mockImplementation(async () => {
    ;(runner as any).db = db
  })
  jest.spyOn(runner as any, 'close').mockResolvedValue(undefined)
  return runner
}

function createChangelogMock(): ChangelogMock {
  return {
    findOne: jest.fn(),
    insertOne: jest.fn(async () => ({ acknowledged: true })),
    deleteOne: jest.fn(async () => ({ deletedCount: 1 })),
    find: jest.fn()
  }
}

describe('MongoMigrationRunner', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('sorts migrations ascending for up and descending for down', () => {
    const changelog = createChangelogMock()
    const runner = createRunner(changelog)
    const collection = { marker: true }
    ;(runner as any).db = { collection: jest.fn(() => collection) }
    const migrations = [
      createMigration('20260315143000003'),
      createMigration('20260315143000001'),
      createMigration('20260315143000002')
    ]
    const originalOrder = migrations.map((migration) => migration.version)
    const up = runner.getCollection(migrations, 'up')
    const down = runner.getCollection(migrations, 'down')
    expect(up.sorted.map((migration) => migration.version)).toEqual([
      '20260315143000001', '20260315143000002', '20260315143000003'
    ])
    expect(down.sorted.map((migration) => migration.version)).toEqual([
      '20260315143000003', '20260315143000002', '20260315143000001'
    ])
    expect(up.changelog).toBe(collection)
    expect(migrations.map((migration) => migration.version)).toEqual(originalOrder)
  })

  it('runs pending migrations in order and records each success', async () => {
    const events: string[] = []
    const first = createMigration('20260315143000001', events)
    const second = createMigration('20260315143000002', events)
    const changelog = createChangelogMock()
    changelog.findOne.mockResolvedValue(null)
    const runner = createRunner(changelog, [second, first])
    jest.spyOn(console, 'log').mockImplementation(() => {})

    await runner.runMigrations([second, first], 'up')

    expect(events).toEqual(['up:20260315143000001', 'up:20260315143000002'])
    expect(changelog.insertOne).toHaveBeenCalledTimes(2)
    expect(changelog.insertOne).toHaveBeenNthCalledWith(1, expect.objectContaining({
      version: first.version,
      name: 'Object',
      appliedAt: expect.any(Date)
    }))
    expect((runner as any).close).toHaveBeenCalledTimes(1)
  })

  it('skips migrations already applied', async () => {
    const migration = createMigration('20260315143000001')
    const changelog = createChangelogMock()
    changelog.findOne.mockResolvedValue({ version: migration.version })
    const runner = createRunner(changelog, [migration])
    jest.spyOn(console, 'log').mockImplementation(() => {})

    await runner.runMigrations([migration], 'up')

    expect(migration.up).not.toHaveBeenCalled()
    expect(changelog.insertOne).not.toHaveBeenCalled()
  })

  it('rolls back applied migrations and removes them from the changelog', async () => {
    const migration = createMigration('20260315143000001')
    const changelog = createChangelogMock()
    changelog.findOne.mockResolvedValue({ version: migration.version })
    const runner = createRunner(changelog, [migration])
    jest.spyOn(console, 'log').mockImplementation(() => {})

    await runner.runMigrations([migration], 'down')

    expect(migration.down).toHaveBeenCalledTimes(1)
    expect(changelog.deleteOne).toHaveBeenCalledWith({ version: migration.version })
  })

  it('returns sorted changelog entries and closes the connection', async () => {
    const entries = [
      { version: 'later', appliedAt: new Date('2026-03-16T00:00:00.000Z') },
      { version: 'earlier', appliedAt: new Date('2026-03-15T00:00:00.000Z') }
    ]
    const cursor = {
      sort: jest.fn(),
      toArray: jest.fn(async () => entries)
    }
    cursor.sort.mockReturnValue(cursor)
    const changelog = createChangelogMock()
    changelog.find.mockReturnValue(cursor)
    const runner = createRunner(changelog)

    await expect(runner.getChangeLog()).resolves.toBe(entries)

    expect(cursor.sort).toHaveBeenCalledWith({ appliedAt: -1 })
    expect((runner as any).close).toHaveBeenCalledTimes(1)
  })

  it('reports migration status from the changelog', async () => {
    const appliedAt = new Date('2026-03-15T14:30:00.000Z')
    const migration = createMigration('20260315143000001')
    const changelog = createChangelogMock()
    changelog.find.mockReturnValue({
      toArray: async () => [{ version: migration.version, appliedAt }]
    })
    const runner = createRunner(changelog, [migration])

    await expect(runner.getStatus()).resolves.toEqual([
      expect.objectContaining({
        version: migration.version,
        applied: true,
        appliedAt
      })
    ])
    expect((runner as any).close).toHaveBeenCalledTimes(1)
  })
})
