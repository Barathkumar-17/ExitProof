import { AppError, errorStatus, type Actor } from "../core/api";
import { currentAdmin } from "./session";

export async function adminRoute(request: Request, run: (actor: Actor) => Promise<unknown>) {
  const headers = { "Cache-Control": "no-store" };
  const requestId = crypto.randomUUID();
  try {
    if (request.method !== "GET" && request.headers.get("sec-fetch-site") === "cross-site") {
      throw new AppError("FORBIDDEN", "Requests from other websites are not allowed.");
    }
    return Response.json(await run(await currentAdmin()), { headers });
  } catch (error) {
    const failure = error instanceof AppError ? error : new AppError("INTERNAL", "Unable to complete the request.");
    return Response.json({ error: { code: failure.code, message: failure.message, requestId } },
      { status: errorStatus[failure.code], headers });
  }
}
