import { api, type IdContext } from "../../../../../src/web/app-api";

export async function GET(request: Request, { params }: IdContext) {
  return api.report(request, (await params).id);
}
