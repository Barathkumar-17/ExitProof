// The web app imports only this function. Barath connects the database in B5.
import type { CaseService } from "../core/api";
import { FixtureCaseService } from "./fixture-service";
const shared = globalThis as typeof globalThis & { exitproofService?: CaseService };
export function getCaseService(): CaseService {
  if (shared.exitproofService) return shared.exitproofService;
  if (process.env.DATA_MODE !== "fixture") throw new Error("Database service is not ready. Set DATA_MODE=fixture.");
  return (shared.exitproofService = new FixtureCaseService());
}
