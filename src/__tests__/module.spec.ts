import { describe, expect, it, jest } from '@jest/globals'
import { MigrationCreateCommand, MigrationRollbackCommand, MigrationRunCommand, MigrationStatusCommand } from '../command.js'
import { MongoMigrationModule } from '../module.js'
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
jest.mock('@nestjs/common', () => ({
  Module: () => (target: any) => target
}))

describe('MongoMigrationModule', () => {
  const config = {
    uri: 'mongodb://localhost:27017/test',
    dbName: 'test',
    changelogCollection: 'migrations',
    migrations: [],
    migrationsPath: '/tmp/migrations',
    naming: { file: 'snake_case' as const, class: 'camelCase' as const }
  }

  it('rejects missing MongoDB connection settings', () => {
    expect(() => MongoMigrationModule.forRoot({ ...config, uri: '' }))
      .toThrow('config is missing required uri or dbName')
    expect(() => MongoMigrationModule.forRoot({ ...config, dbName: '' }))
      .toThrow('config is missing required uri or dbName')
  })

  it('registers the runner and migration commands', () => {
    const dynamicModule = MongoMigrationModule.forRoot(config)
    const providers = dynamicModule.providers ?? []

    expect(providers).toContain(MigrationRunCommand)
    expect(providers).toContain(MigrationRollbackCommand)
    expect(providers).toContain(MigrationStatusCommand)
    expect(providers).toContain(MigrationCreateCommand)
    expect(dynamicModule.exports).toContain(MongoMigrationRunner)

    const runnerProvider = providers.find(
      (provider) => typeof provider === 'object' && provider.provide === MongoMigrationRunner
    )
    expect(runnerProvider).toBeDefined()
    if (runnerProvider && typeof runnerProvider === 'object' && 'useFactory' in runnerProvider) {
      expect(runnerProvider.useFactory!().config).toEqual(config)
    }
  })
})
