// The HTTP API in docs/CONTRACTS.md. Route files only pass requests to these handlers.
import { z } from "zod";
import {
  AppError, approvePlanSchema, createCaseSchema, createPlanSchema, errorStatus, resumeSchema,
  type Actor, type CaseService, type ErrorBody, type ErrorCode,
} from "../core/api";
import { requireSamplePeople } from "./public-demo";

export type ApiDeps = {
  service: () => CaseService;
  authenticate: () => Promise<Actor>;
  log?: (requestId: string, error: unknown) => void;
};
type Call = { service: CaseService; actor: Actor };

const MAX_KEY_LENGTH = 200;

async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const json: unknown = await request.json().catch(() => {
    throw new AppError("INVALID_INPUT", "The request body must be JSON.");
  });
  const parsed = schema.safeParse(json);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = issue?.path.join(".");
  throw new AppError("INVALID_INPUT", field ? `${field}: ${issue?.message}` : (issue?.message ?? "Invalid input."));
}

function idempotencyKey(request: Request): string {
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key || key.length > MAX_KEY_LENGTH) throw new AppError("INVALID_INPUT", "Send an Idempotency-Key header of up to 200 characters.");
  return key;
}

function reply(body: unknown, status: number, requestId: string): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId } });
}

export function createApi({ service, authenticate, log = logError }: ApiDeps) {
  /** Checks the admin, runs one service call and turns any failure into an ErrorBody. */
  async function handle(request: Request, status: number, run: (call: Call) => Promise<unknown>): Promise<Response> {
    const requestId = crypto.randomUUID();
    try {
      if (request.method !== "GET" && request.headers.get("sec-fetch-site") === "cross-site") {
        throw new AppError("FORBIDDEN", "Requests from other websites are not allowed.");
      }
      const actor = await authenticate();
      return reply(await run({ actor, service: service() }), status, requestId);
    } catch (error) {
      const code: ErrorCode = error instanceof AppError ? error.code : "INTERNAL";
      if (code === "INTERNAL") log(requestId, error);
      const message = error instanceof AppError && code !== "INTERNAL" ? error.message : "Something went wrong. Try again.";
      const body: ErrorBody = { error: { code, message, requestId } };
      return reply(body, errorStatus[code], requestId);
    }
  }

  return {
    list: (request: Request) => handle(request, 200, (c) => c.service.list()),
    get: (request: Request, id: string) => handle(request, 200, (c) => c.service.get(id)),
    report: (request: Request, id: string) => handle(request, 200, (c) => c.service.report(id)),
    create: (request: Request) => handle(request, 201, async ({ service, actor }) => {
      const key = idempotencyKey(request);
      const people = await readBody(request, createCaseSchema);
      requireSamplePeople(people);
      return service.create(people, { actor, idempotencyKey: key });
    }),
    discover: (request: Request, id: string) => handle(request, 202, ({ service, actor }) => service.discover(id, { actor })),
    confirmIdentity: (request: Request, id: string) => handle(request, 200, ({ service, actor }) => service.confirmIdentity(id, { actor })),
    createPlan: (request: Request, id: string) => handle(request, 201, async ({ service, actor }) => {
      const { selectedKeyIds } = await readBody(request, createPlanSchema);
      return service.createPlan(id, selectedKeyIds, { actor });
    }),
    approve: (request: Request, id: string) => handle(request, 202, async ({ service, actor }) => {
      const key = idempotencyKey(request);
      const { planHash } = await readBody(request, approvePlanSchema);
      return service.approvePlan(id, planHash, { actor, idempotencyKey: key });
    }),
    resume: (request: Request, id: string) => handle(request, 202, async ({ service, actor }) => {
      const { provider } = await readBody(request, resumeSchema);
      return service.resume(id, provider, { actor });
    }),
    skip: (request: Request, id: string) => handle(request, 200, ({ service, actor }) => service.skip(id, { actor })),
    verify: (request: Request, id: string) => handle(request, 202, ({ service, actor }) => service.verify(id, { actor })),
  };
}

/** Details stay on the server, and are left out of production logs. */
function logError(requestId: string, error: unknown): void {
  const detail = error instanceof Error ? (process.env.NODE_ENV === "production" ? error.name : error.stack) : "unknown error";
  console.error(`[${requestId}] ${detail}`);
}
