import { CommandFactory } from "nest-commander";
import { MongoMigrationModule } from "./module";
import { IMongoMigration } from "./adapter";
import { MigrationNamingOptions } from "./naming";

export type MongoMigrationInput = {
  uri: string;
  dbName: string;
  changelogCollection: string;
  migrations: IMongoMigration[];
  migrationsPath: string;
  naming?: MigrationNamingOptions;
  logLevels: ("verbose" | "debug" | "log" | "warn" | "error" | "fatal")[];
};


export const runMongoMigrationCLI = async (module: MongoMigrationInput) =>
  CommandFactory.run(
    MongoMigrationModule.forRoot({
      uri: module.uri,
      dbName: module.dbName,
      changelogCollection: module.changelogCollection,
      migrations: module.migrations,
      migrationsPath: module.migrationsPath,
      naming: module.naming
    }),
    module.logLevels ?? ['log', 'warn', 'error'],
  );
