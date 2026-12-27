import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { MigrationCreateCommand, MigrationRollbackCommand } from '../command.js'
import { MigrationNamingOptions } from '../naming.js'
import { MongoMigrationRunner } from '../runner.js'

jest.mock('inquirer', () => ({
  __esModule: true,
  default: { prompt: jest.fn() }
}))
jest.mock('nest-commander', () => ({
  Command: () => (target: any) => target,
  CommandRunner: class {},
  Option: () => () => undefined
}))

describe('MigrationCreateCommand', () => {
  let migrationsPath: string
  let cliPath: string
  let originalArgv: string[]

  beforeEach(() => {
    migrationsPath = mkdtempSync(join(tmpdir(), 'mongo-migration-test-'))
    cliPath = join(migrationsPath, 'cli.ts')
    originalArgv = [...process.argv]
    process.argv[1] = cliPath
    writeFileSync(cliPath, [
      "import { runMongoMigrationCLI } from '@mikemajesty/mongo-migration'",
      "import path from 'path'",
      '',
      'runMongoMigrationCLI({',
      '  migrations: [],',
      '  migrationsPath: path.resolve(__dirname)',
      '})',
      ''
    ].join('\n'))
    jest.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
    process.argv.splice(0, process.argv.length, ...originalArgv)
    rmSync(migrationsPath, { recursive: true, force: true })
  })

  function createCommand(
    naming?: MigrationNamingOptions,
    directory = migrationsPath
  ): MigrationCreateCommand {
    const runner = {
      config: {
        migrationsPath: directory,
        migrations: [],
        naming
      }
    } as unknown as MongoMigrationRunner
    return new MigrationCreateCommand(runner)
  }

  it('rolls back a requested migration without exiting the host process', async () => {
    const migration = { version: '20260315143000001' }
    const runMigrations = jest.fn(async (_migrations: unknown[], _direction: string) => {})
    const command = new MigrationRollbackCommand({
      config: { migrations: [migration] },
      runMigrations
    } as unknown as MongoMigrationRunner)

    await command.run([`version=${migration.version}`])

    expect(runMigrations).toHaveBeenCalledWith([migration], 'down')
  })

  it('reports an unknown migration as an error', async () => {
    const command = new MigrationRollbackCommand({
      config: { migrations: [] },
      runMigrations: jest.fn()
    } as unknown as MongoMigrationRunner)

    await expect(command.run(['version=missing'])).rejects.toThrow('Migration with version missing not found')
  })

  it('creates a timestamped kebab-case file and PascalCase class by default', async () => {
    await createCommand().run(['AddUserIndex'])

    const [fileName] = readdirSync(migrationsPath).filter((file) => file !== 'cli.ts')
    expect(fileName).toMatch(/^\d{17}_add-user-index\.ts$/)

    const contents = readFileSync(join(migrationsPath, fileName), 'utf8')
    expect(contents).toContain('export class AddUserIndex implements IMongoMigration')
    expect(contents).toContain(`return '${fileName.slice(0, 17)}'`)
    const cliContents = readFileSync(cliPath, 'utf8')
    expect(cliContents).toContain(`import { AddUserIndex } from './${fileName.replace('.ts', '')}'`)
    expect(cliContents).toContain('migrations: [new AddUserIndex()]')
  })

  it('uses configured file and class naming independently', async () => {
    await createCommand({ file: 'snake_case', class: 'camelCase' }).run(['AddUserIndex'])

    const [fileName] = readdirSync(migrationsPath).filter((file) => file !== 'cli.ts')
    expect(fileName).toMatch(/^\d{17}_add_user_index\.ts$/)

    const contents = readFileSync(join(migrationsPath, fileName), 'utf8')
    expect(contents).toContain('export class addUserIndex implements IMongoMigration')
  })

  it('uses defaults for naming properties that are omitted', async () => {
    await createCommand({ file: 'PascalCase' }).run(['AddUserIndex'])

    const [fileName] = readdirSync(migrationsPath).filter((file) => file !== 'cli.ts')
    expect(fileName).toMatch(/^\d{17}_AddUserIndex\.ts$/)
    expect(readFileSync(join(migrationsPath, fileName), 'utf8'))
      .toContain('export class AddUserIndex implements IMongoMigration')
  })

  it('registers the generated migration using a relative path when the CLI is elsewhere', async () => {
    const separateMigrationsPath = join(migrationsPath, 'migrations')
    mkdirSync(separateMigrationsPath)

    await createCommand(undefined, separateMigrationsPath).run(['AddUserIndex'])

    const [fileName] = readdirSync(separateMigrationsPath)
    const cliContents = readFileSync(cliPath, 'utf8')
    expect(cliContents).toContain(`from './migrations/${fileName.replace('.ts', '')}'`)
    expect(cliContents).toContain('new AddUserIndex()')
  })

  it('fails when the migration directory does not exist', async () => {
    const command = createCommand(undefined, join(migrationsPath, 'missing'))
    await expect(command.run(['AddUserIndex'])).rejects.toThrow('Migrations directory does not exist')
  })
})
