import type { CaseService } from "../core/api";
import { createPool } from "../db/pool";
import { DatabaseCaseService } from "./database-service";
import { FixtureCaseService } from "./fixture-service";

const shared = globalThis as typeof globalThis & {
  exitproofFixture?: FixtureCaseService;
  exitproofPool?: ReturnType<typeof createPool>;
};
// Next dev can load separate copies of AppError for different routes. Share
// connections, but keep the service in the same module graph as its handler.
export function sharedPool() { return shared.exitproofPool ??= createPool(); }
let database: DatabaseCaseService | undefined;
export function getCaseService(): CaseService {
  switch (process.env.DATA_MODE) {
    case "fixture": return shared.exitproofFixture ??= new FixtureCaseService();
    case "database": return database ??= new DatabaseCaseService(sharedPool());
    default: throw new Error("Set DATA_MODE to fixture or database.");
  }
}
