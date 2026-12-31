import { api } from "../../../src/web/app-api";

export const GET = (request: Request) => api.list(request);
export const POST = (request: Request) => api.create(request);
