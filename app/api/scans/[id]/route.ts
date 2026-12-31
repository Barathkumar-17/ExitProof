import { scanService } from "../../../../src/services/scans";
import { adminRoute } from "../../../../src/web/admin-route";
import type { IdContext } from "../../../../src/web/app-api";

export const GET = (request: Request, context: IdContext) =>
  adminRoute(request, async () => scanService().get((await context.params).id));
