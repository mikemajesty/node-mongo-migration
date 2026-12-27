import { describe, expect, it } from '@jest/globals'
import { join } from 'path'
import { tmpdir } from 'os'
import { addMigrationToCliSource } from '../cli-updater.js'

describe('addMigrationToCliSource', () => {
  const workspace = join(tmpdir(), 'mongo-migration-cli-updater')
  const cliPath = join(workspace, 'src', 'infra', 'database', 'mongo', 'migrations', 'cli.ts')

  it('adds the migration import and instance to the standard CLI', () => {
    const migrationPath = join(workspace, 'src', 'infra', 'database', 'mongo', 'migrations', '20261205044352767_add-user-index.ts')
    const source = [
      "import { runMongoMigrationCLI } from '@mikemajesty/mongo-migration'",
      "import { CreateCatsCollection } from './20261205044318831_create-cats-collection'",
      '',
      'runMongoMigrationCLI({',
      '  migrations: [new CreateCatsCollection()],',
      '  migrationsPath: path.resolve(__dirname)',
      '})',
      ''
    ].join('\n')

    const updated = addMigrationToCliSource(source, cliPath, migrationPath, 'AddUserIndex')

    expect(updated).toContain("import { AddUserIndex } from './20261205044352767_add-user-index'")
    expect(updated).toContain('migrations: [new AddUserIndex(), new CreateCatsCollection()]')
  })

  it('uses a relative import when the migration directory differs from the CLI directory', () => {
    const migrationPath = join(workspace, 'src', 'infra', 'database', 'mongo', 'migrations', '20261205044352767_add-user-index.ts')
    const separateCliPath = join(workspace, 'src', 'infra', 'database', 'mongo', 'cli.ts')
    const source = [
      "import { runMongoMigrationCLI } from '@mikemajesty/mongo-migration'",
      '',
      'runMongoMigrationCLI({ migrations: [], migrationsPath: path.resolve(__dirname) })',
      ''
    ].join('\n')

    const updated = addMigrationToCliSource(source, separateCliPath, migrationPath, 'AddUserIndex')

    expect(updated).toContain("import { AddUserIndex } from './migrations/20261205044352767_add-user-index'")
    expect(updated).toContain('migrations: [new AddUserIndex()]')
  })

  it('preserves CRLF line endings and supports multiline arrays', () => {
    const migrationPath = join(workspace, 'src', 'infra', 'database', 'mongo', 'migrations', '20261205044352767_add-user-index.ts')
    const source = [
      "import { runMongoMigrationCLI } from '@mikemajesty/mongo-migration'",
      '',
      'runMongoMigrationCLI({',
      '  migrations: [',
      '    // Existing migrations',
      '    new CreateCatsCollection(),',
      '  ],',
      '})',
      ''
    ].join('\r\n')

    const updated = addMigrationToCliSource(source, cliPath, migrationPath, 'AddUserIndex')

    expect(updated).toContain('    new AddUserIndex(),\r\n    // Existing migrations\r\n    new CreateCatsCollection(),')
    expect(updated).not.toMatch(/(?<!\r)\n/)
  })

  it('fails rather than editing a CLI without a migrations array', () => {
    const source = "import { runMongoMigrationCLI } from '@mikemajesty/mongo-migration'\nrunMongoMigrationCLI({})\n"

    expect(() => addMigrationToCliSource(source, cliPath, cliPath, 'AddUserIndex'))
      .toThrow('Expected exactly one migrations: [...] array')
  })
})
