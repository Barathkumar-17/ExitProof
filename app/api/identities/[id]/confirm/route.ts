import { api, type IdContext } from "../../../../../src/web/app-api";

export async function POST(request: Request, { params }: IdContext) {
  return api.confirmIdentity(request, (await params).id);
}
