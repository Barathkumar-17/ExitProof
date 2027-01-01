import { z } from "zod";
import { AppError } from "../../../../../src/core/api";
import { sharedPool } from "../../../../../src/services";
import { evidence } from "../../../../../src/services/evidence";
import { adminRoute } from "../../../../../src/web/admin-route";
import type { IdContext } from "../../../../../src/web/app-api";

export async function GET(request: Request, context: IdContext) {
  const response = await adminRoute(request, async () => {
    if (process.env.DATA_MODE !== "database") {
      throw new AppError("INVALID_STATE", "Evidence exports require database mode.");
    }
    const { id } = await context.params;
    if (!z.uuid().safeParse(id).success) throw new AppError("NOT_FOUND", "Case not found.");
    return evidence(sharedPool(), id, process.env.EVIDENCE_SIGNING_KEY);
  });
  if (response.ok) response.headers.set("Content-Disposition", 'attachment; filename="exitproof-evidence.json"');
  return response;
}
