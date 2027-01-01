import { getCaseService, sharedPool } from "../../../../../src/services";
import { readTimeline } from "../../../../../src/services/timeline";
import { adminRoute } from "../../../../../src/web/admin-route";
import type { IdContext } from "../../../../../src/web/app-api";

/** Fixture mode keeps no event log, so it has nothing to replay. */
export const GET = (request: Request, context: IdContext) => adminRoute(request, async () => {
  const { id } = await context.params;
  if (process.env.DATA_MODE === "database") return readTimeline(sharedPool(), id);
  // Still says "not found". Unlike get, this does not move a sample case forward.
  await getCaseService().report(id);
  return [];
});
