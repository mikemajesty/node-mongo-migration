# @mikemajesty/mongo-migration

MongoDB migration runner for NestJS and Node.js applications, powered by `nest-commander`.

It provides a small CLI for creating migrations, running pending migrations, checking migration status, and rolling back applied migrations.

## Features

- Class-based TypeScript migrations
- Timestamp string versions such as `20260315143000123`
- Configurable MongoDB changelog collection
- Idempotent `migration:run` command that skips already applied migrations
- Interactive rollback from the list of applied migrations
- Rollback by version
- Migration file generator

## Installation

```bash
npm install @mikemajesty/mongo-migration mongodb
```

`mongodb` is a peer dependency and must be installed by the consuming application.

## Create Your Migration CLI File

The consuming application must create a TypeScript file that calls `runMongoMigrationCLI`. This file can be placed in any folder. The important parts are:

- `migrations` must contain the migration classes that can be executed.
- `migrationsPath` must point to the folder where migration files are stored.
- The npm scripts must point to this CLI file.

Example: `src/infra/database/mongo/migrations/cli.ts`

```ts
import { runMongoMigrationCLI } from '@mikemajesty/mongo-migration'
import 'dotenv/config'
import path from 'path'
import { CreateCatsCollection } from './20260315143000123-create-cats-collection'

runMongoMigrationCLI({
	uri: process.env.MONGO_URL as string,
	dbName: process.env.MONGO_DATABASE as string,
	changelogCollection: 'changelog',
	migrations: [new CreateCatsCollection()],
	migrationsPath: path.resolve(__dirname),
	naming: {
		file: 'kebab-case',
		class: 'PascalCase'
	},
	logLevels: ['warn', 'error'],
})
```

If you place the CLI file somewhere else, keep the same idea: import the migrations from their real location and set `migrationsPath` to the directory where new migration files should be created.

In this example, `migrationsPath: path.resolve(__dirname)` works because `cli.ts` is in the same folder as the migration files. If your CLI file is in another folder, `migrationsPath` must point to the folder where the migration files are located.

## Create a Migration

Each migration must implement `IMongoMigration`.

Example: `src/infra/database/mongo/migrations/20260315143000123-create-cats-collection.ts`

```ts
import { IMongoMigration } from '@mikemajesty/mongo-migration'
import { Db } from 'mongodb'

export class CreateCatsCollection implements IMongoMigration {
	get version(): string {
		return '20260315143000123'
	}

	async up(db: Db): Promise<void> {
		await db.createCollection('cats')
	}

	async down(db: Db): Promise<void> {
		await db.dropCollection('cats')
	}
}
```

If you write a migration file manually, import it in your CLI file and add an instance to the `migrations` array. Files created with `migration:create` are registered automatically.

```ts
migrations: [new CreateCatsCollection()]
```

## Configure NPM Scripts

Point your package scripts to the CLI file created by your application.

```json
{
	"scripts": {
		"migration-mongo:create": "ts-node -r tsconfig-paths/register ./src/infra/database/mongo/migrations/cli.ts migration:create",
		"migration-mongo:run": "ts-node -r tsconfig-paths/register ./src/infra/database/mongo/migrations/cli.ts migration:run",
		"migration-mongo:rollback": "ts-node -r tsconfig-paths/register ./src/infra/database/mongo/migrations/cli.ts migration:rollback",
		"migration-mongo:status": "ts-node -r tsconfig-paths/register ./src/infra/database/mongo/migrations/cli.ts migration:status"
	}
}
```

If your CLI file is in another folder, update the script path accordingly.

## Commands

### Run pending migrations

```bash
npm run migration-mongo:run
```

Runs all migrations in ascending version order. Already applied migrations are skipped. When a migration runs successfully, the runner stores `{ version, name, appliedAt }` in the configured changelog collection.

### Check migration status

```bash
npm run migration-mongo:status
```

Prints a table with the migration version, class name, applied status, and applied date.

### Roll back interactively

```bash
npm run migration-mongo:rollback
```

Without parameters, rollback reads the changelog collection, sorts applied migrations by `appliedAt` descending, and lets you choose one from an interactive CLI prompt.

### Roll back by version

```bash
npm run migration-mongo:rollback -- version=20260315143000123
```

Runs the selected migration's `down` method and removes it from the changelog collection.

The selected migration version must still exist in the `migrations` array configured in your CLI file.

### Create a migration file

```bash
npm run migration-mongo:create -- AddUserIndex
```

You can also use the named option:

```bash
npm run migration-mongo:create -- --name AddUserIndex
```

The file is created inside `migrationsPath`, and `migration:create` adds its import and instance to the `migrations` array in the TypeScript CLI file used to run the command. The CLI must pass `migrations` as a literal array to `runMongoMigrationCLI`; run the create command through the TypeScript source CLI (for example, using `ts-node`).

## Configuration

| Option | Description |
| --- | --- |
| `uri` | MongoDB connection string. |
| `dbName` | MongoDB database name. |
| `changelogCollection` | Collection used to store applied migrations. |
| `migrations` | Migration instances available to run or roll back. |
| `migrationsPath` | Directory used by `migration:create` to write new migration files. |
| `naming` | Naming formats for generated migration files and classes. Defaults to `kebab-case` files and `PascalCase` classes. |
| `logLevels` | Nest logger levels passed to `CommandFactory.run`. |

`naming.file` accepts `kebab-case`, `snake_case`, `camelCase`, or `PascalCase`. `naming.class` accepts `PascalCase`, `camelCase`, or `snake_case`. You can set either property independently; omitted properties use their defaults.


## Recommended Structure

```text
src/
	infra/
		database/
			mongo/
				migrations/
					cli.ts
					20260315143000123-create-cats-collection.ts
					20260316100530987-add-user-index.ts
```

The structure is only a recommendation. The CLI file can live anywhere as long as your imports, `migrationsPath`, and package scripts point to the correct locations.

## Notes

- New migration versions use the UTC timestamp format `YYYYMMDDHHmmssSSS` (milliseconds), so lexical sorting follows creation time.
- Existing migrations can keep their current versions. Do not rename a migration or change its version after it has been applied.
- `migration:create` creates the file and registers it in the CLI's `migrations` array automatically. Run it through the TypeScript source CLI, not the compiled JavaScript file.
- Rollback depends on the `down` method. Write it carefully and test it before using it in production.
- In production, run migrations before starting the application or as a separate deployment step.
