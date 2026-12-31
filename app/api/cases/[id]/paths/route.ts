import { getCaseService } from "../../../../../src/services";
import { casePaths } from "../../../../../src/services/paths";
import { adminRoute } from "../../../../../src/web/admin-route";
import type { IdContext } from "../../../../../src/web/app-api";

export const GET = (request: Request, context: IdContext) =>
  adminRoute(request, async () => casePaths(await getCaseService().get((await context.params).id)));
