import type { CaseService } from "../core/api";
import { createPool } from "../db/pool";
import { DatabaseCaseService } from "./database-service";
import { FixtureCaseService } from "./fixture-service";

const shared = globalThis as typeof globalThis & {
  exitproofServices?: Partial<Record<"fixture" | "database", CaseService>>;
};
export function getCaseService(): CaseService {
  const services = shared.exitproofServices ??= {};
  switch (process.env.DATA_MODE) {
    case "fixture": return services.fixture ??= new FixtureCaseService();
    case "database": return services.database ??= new DatabaseCaseService(createPool());
    default: throw new Error("Set DATA_MODE to fixture or database.");
  }
}
