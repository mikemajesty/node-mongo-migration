import { bold, green, red } from 'colorette'
import inquirer from 'inquirer'
import { Command, CommandRunner, Option } from 'nest-commander'
import { MongoMigrationRunner } from './runner.js'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { extname, resolve } from 'path'
import { DEFAULT_MIGRATION_NAMING, formatMigrationName } from './naming.js'
import { addMigrationToCliSource } from './cli-updater.js'

@Command({ name: 'migration:run', options: { isDefault: true } })
export class MigrationRunCommand extends CommandRunner {
  constructor(private runner: MongoMigrationRunner) {
    super()
  }

  async run() {
    await this.runner.runMigrations(this.runner.config.migrations, 'up')
  }
}

@Command({ name: 'migration:rollback' })
export class MigrationRollbackCommand extends CommandRunner {
  constructor(private runner: MongoMigrationRunner) {
    super()
  }

  async run(passedParams: string[]) {
    const { version } = await this.parseParams(passedParams)
    if (version) {
      const migration = this.runner.config.migrations.find((m) => m.version === version)
      if (!migration) {
        throw new Error(`Migration with version ${version} not found.`)
      }
      await this.runner.runMigrations([migration], 'down')
      return
    }
    throw new Error(`Version parameter is required for rollback. Use --version=VERSION`)
  }

  private async askVersion(): Promise<string> {
    const appliedMigrations = await this.runner.getChangeLog()
    const appliedVersions = appliedMigrations.map((m) => m.version.concat(` - `).concat(m.name))

    if (appliedVersions.length === 0) {
      const answer = await inquirer.prompt([
        {
          type: 'input',
          name: 'version',
          message: 'Migration version:',
          validate: (input) => (input.trim() ? true : 'Version is required')
        }
      ])
      return answer.version
    }

    const answer = await inquirer.prompt([
      {
        type: 'select',
        name: 'version',
        message: 'Migration version:',
        choices: appliedVersions
      }
    ])
    return answer.version.split(` - `)[0]
  }

  private async parseParams(params: string[]): Promise<{ version?: string }> {
    const versionParam = params.find((p) => p.startsWith('version='))
    if (versionParam) {
      const version = versionParam.split('=')[1]
      return { version }
    }

    const versionInput = await this.askVersion()
    return { version: versionInput }
  }
}

@Command({ name: 'migration:status', options: { isDefault: true } })
export class MigrationStatusCommand extends CommandRunner {
  constructor(private runner: MongoMigrationRunner) {
    super()
  }

  async run() {
    const status = await this.runner.getStatus()
    console.table(status, ['version', 'name', 'applied', 'appliedAt'])
  }
}

const MIGRATION_NAME_REGEX = /^[A-Za-z][A-Za-z0-9]*$/;

function validateName(name: string, context: string): void {
  if (!name || name.trim() === '') {
    throw new Error(`${context}: Migration name is required`)
  }
  if (!MIGRATION_NAME_REGEX.test(name)) {
    throw new Error(
      `${context}: Name must start with a letter and contain only letters and numbers. Example: AddUserIndex`
    )
  }
}

@Command({ name: 'migration:create' })
export class MigrationCreateCommand extends CommandRunner {
  constructor(private runner: MongoMigrationRunner) {
    super();
  }

  async run(passedParams: string[], options?: MigrationCreateOptions): Promise<void> {
    const migrationsDir = this.runner.config.migrationsPath;

    const name = await this.getName(options, passedParams);
    validateName(name, MigrationCreateCommand.name);

    if (!existsSync(migrationsDir)) {
      throw new Error(
        `${MigrationCreateCommand.name}: ${red(`Migrations directory does not exist: ${migrationsDir}`)}`
      );
    }

    const version = this.getTimestampVersion();
    const naming = this.runner.config.naming;
    const className = formatMigrationName(
      name,
      naming?.class ?? DEFAULT_MIGRATION_NAMING.class
    );
    const fileName = `${version}_${formatMigrationName(
      name,
      naming?.file ?? DEFAULT_MIGRATION_NAMING.file
    )}.ts`;
    const filePath = resolve(migrationsDir, fileName);
    if (existsSync(filePath)) {
      throw new Error(`Migration ${fileName} already exists`)
    }

    const cliPath = this.getCliPath();
    const cliSource = readFileSync(cliPath, 'utf8');
    const updatedCliSource = addMigrationToCliSource(cliSource, cliPath, filePath, className);
    const content = this.generateTemplate(className, version);

    writeFileSync(filePath, content);
    try {
      writeFileSync(cliPath, updatedCliSource);
    } catch (error) {
      throw new Error(
        `Migration was created at ${filePath}, but the CLI file could not be updated at ${cliPath}: ${String(error)}`
      );
    }

    console.log(green(`✅ Migration created and added to CLI: ${bold(fileName)}`));
    console.log(`📁 Path: ${filePath}`);
    console.log(`🧭 CLI updated: ${cliPath}`);
    console.log(green(`\n✨ Don't forget to run the migration:`));
    console.log(`  npm run migration-mongo:run`);
  }
  private getCliPath(): string {
    const entrypoint = process.argv[1];
    if (!entrypoint) {
      throw new Error('Could not determine the CLI file from process.argv[1]');
    }
    const cliPath = resolve(entrypoint);
    if (extname(cliPath).toLowerCase() !== '.ts') {
      throw new Error(
        `migration:create must run through the TypeScript CLI source file. Received: ${cliPath}`
      );
    }
    if (!existsSync(cliPath)) {
      throw new Error(`CLI file does not exist: ${cliPath}`);
    }
    return cliPath;
  }

  private async getName(options: MigrationCreateOptions | undefined, passedParams: string[]): Promise<string> {
    const name = options?.name || passedParams[0];
    return name || (await this.askMigrationName());
  }

  private async askMigrationName(): Promise<string> {
    const answer = await inquirer.prompt([
      {
        type: 'input',
        name: 'name',
        message: `Migration name (e.g., AddUserIndex):`,
        validate: (input) => {
          if (!input || input.trim() === '') return 'Name is required';
          if (!/^[A-Za-z][A-Za-z0-9]*$/.test(input)) {
            return 'Name must start with a letter and contain only letters and numbers';
          }
          return true;
        }
      }
    ]);
    return answer.name;
  }

  private getTimestampVersion(): string {
    // UTC timestamp with millisecond precision, formatted for lexical sorting.
    return new Date().toISOString().replace(/\D/g, '').slice(0, 17);
  }

  private generateTemplate(className: string, version: string): string {
    return `import { IMongoMigration } from '@mikemajesty/mongo-migration';
import { Db } from 'mongodb';

export class ${className} implements IMongoMigration {
  get version(): string {
    return '${version}';
  }

  async up(db: Db): Promise<void> {
    // TODO: Implement up migration
  }

  async down(db: Db): Promise<void> {
    // TODO: Implement down migration
  }
}`;
  }

  @Option({
    flags: '-n, --name <name>',
    description: 'Migration name (e.g., AddUserIndex)',
  })
  parseName(val: string): string {
    return val;
  }
}


export type MigrationCreateOptions = {
  name?: string;
}