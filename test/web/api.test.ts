import assert from "node:assert/strict";
import { test } from "node:test";
import { AppError, caseSummarySchema, caseViewSchema, errorStatus, reportSchema, type CaseService, type ErrorCode } from "../../src/core/api";
import { FixtureCaseService, sampleCase } from "../../src/services/fixture-service";
import { createApi } from "../../src/web/api";

const actor = { email: "admin@example.com" };
const setup = (service: CaseService = new FixtureCaseService()) => createApi({ service: () => service, authenticate: async () => actor, log: () => {} });

function post(body?: unknown, headers: Record<string, string> = {}): Request {
  const payload = body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body);
  return new Request("http://localhost/api", { method: "POST", headers, body: payload });
}
const key = { "Idempotency-Key": "k-1" };
const newCase = () => { const { leaver, successor } = sampleCase(); return { leaver, successor }; };

async function expectError(response: Response, code: ErrorCode) {
  assert.equal(response.status, errorStatus[code]);
  const body = await response.json();
  assert.equal(body.error.code, code);
  assert.ok(body.error.requestId);
  assert.equal(response.headers.get("x-request-id"), body.error.requestId);
  return body.error.message as string;
}

/** A service where every method fails the same way. */
function failing(error: Error): CaseService {
  return new Proxy({} as CaseService, { get: () => async () => { throw error; } });
}

/** Every endpoint, called with valid input. */
const calls: [string, (api: ReturnType<typeof createApi>) => Promise<Response>][] = [
  ["list", (a) => a.list(new Request("http://localhost/api"))],
  ["create", (a) => a.create(post(newCase(), key))],
  ["get", (a) => a.get(new Request("http://localhost/api"), "case-1")],
  ["discover", (a) => a.discover(post(), "case-1")],
  ["confirmIdentity", (a) => a.confirmIdentity(post(), "leaver-github")],
  ["createPlan", (a) => a.createPlan(post({ selectedKeyIds: [] }), "case-1")],
  ["approve", (a) => a.approve(post({ planHash: "h" }, key), "plan-1")],
  ["resume", (a) => a.resume(post({ provider: "github" }), "case-1")],
  ["skip", (a) => a.skip(post(), "step-1")],
  ["verify", (a) => a.verify(post(), "case-1")],
  ["report", (a) => a.report(new Request("http://localhost/api"), "case-1")],
];

test("every endpoint refuses a caller who is not signed in or not an admin", async () => {
  for (const code of ["UNAUTHENTICATED", "FORBIDDEN"] as const) {
    let touched = false;
    const api = createApi({ service: () => { touched = true; return new FixtureCaseService(); }, authenticate: async () => { throw new AppError(code, "No."); }, log: () => {} });
    for (const [, call] of calls) await expectError(await call(api), code);
    assert.equal(touched, false, "the service must not be reached");
  }
});

test("every error code maps to its status on every endpoint", async () => {
  for (const code of Object.keys(errorStatus) as ErrorCode[]) {
    const api = setup(failing(new AppError(code, `message for ${code}`)));
    for (const [, call] of calls) await expectError(await call(api), code);
  }
});

test("unexpected errors are INTERNAL with no private details", async () => {
  const api = setup(failing(new Error("password=hunter2")));
  for (const [, call] of calls) {
    const message = await expectError(await call(api), "INTERNAL");
    assert.doesNotMatch(message, /hunter2/);
  }
});

test("a service that cannot start is reported as INTERNAL", async () => {
  const api = createApi({ service: () => { throw new Error("Database service is not ready."); }, authenticate: async () => actor, log: () => {} });
  await expectError(await api.list(new Request("http://localhost/api")), "INTERNAL");
});

test("bad bodies are INVALID_INPUT", async () => {
  const api = setup();
  const same = { leaver: newCase().leaver, successor: newCase().leaver };
  for (const body of [undefined, "{not json", {}, same, { ...newCase(), leaver: { name: "", email: "x", githubUsername: "a b" } }]) {
    await expectError(await api.create(post(body, key)), "INVALID_INPUT");
  }
  await expectError(await api.createPlan(post({ selectedKeyIds: "i2" }), "case-1"), "INVALID_INPUT");
  await expectError(await api.approve(post({ planHash: "" }, key), "plan-1"), "INVALID_INPUT");
  await expectError(await api.resume(post({ provider: "slack" }), "case-1"), "INVALID_INPUT");
});

test("create and approve require an Idempotency-Key and pass it on", async () => {
  const api = setup();
  for (const headers of [{}, { "Idempotency-Key": "   " }, { "Idempotency-Key": "x".repeat(201) }] as Record<string, string>[]) {
    await expectError(await api.create(post(newCase(), headers)), "INVALID_INPUT");
    await expectError(await api.approve(post({ planHash: "h" }, headers), "plan-1"), "INVALID_INPUT");
  }
  const seen: unknown[] = [];
  const spy = new FixtureCaseService();
  spy.create = async (_input, options?: unknown) => { seen.push(options); return sampleCase(); };
  await setup(spy).create(post(newCase(), key));
  assert.deepEqual(seen, [{ actor, idempotencyKey: "k-1" }]);
});

test("a write from another website is refused", async () => {
  const api = setup();
  await expectError(await api.discover(post(undefined, { "Sec-Fetch-Site": "cross-site" }), "case-1"), "FORBIDDEN");
  assert.equal((await api.discover(post(undefined, { "Sec-Fetch-Site": "same-origin" }), "case-1")).status, 202);
});

test("every route returns its documented status and shape", async () => {
  const api = setup(), get = () => new Request("http://localhost/api");
  const list = await api.list(get());
  assert.equal(list.status, 200);
  assert.equal(list.headers.get("cache-control"), "no-store");
  caseSummarySchema.array().parse(await list.json());

  const expectCase = async (response: Response, status: number) => {
    assert.equal(response.status, status);
    return caseViewSchema.parse(await response.json());
  };
  const created = await expectCase(await api.create(post(newCase(), key)), 201);
  await expectCase(await api.discover(post(), created.id), 202);
  await expectCase(await api.get(get(), created.id), 200);
  await expectCase(await api.confirmIdentity(post(), "leaver-github"), 200);
  const planned = await expectCase(await api.createPlan(post({ selectedKeyIds: ["i2"] }), created.id), 201);
  const plan = planned.plan!;
  await expectError(await api.approve(post({ planHash: "old" }, key), plan.id), "PLAN_CHANGED");
  await expectCase(await api.approve(post({ planHash: plan.hash }, key), plan.id), 202);
  await expectCase(await api.resume(post({ provider: "github" }), "example-paused"), 202);
  const paused = await expectCase(await setup().get(get(), "example-paused"), 200);
  await expectCase(await setup().skip(post(), paused.steps.find((s) => s.state === "paused")!.id), 200);
  for (let i = 0; i < 30; i++) await api.get(get(), created.id);
  await expectCase(await api.verify(post(), created.id), 202);
  const report = await api.report(get(), created.id);
  assert.equal(report.status, 200);
  reportSchema.parse(await report.json());
  await expectError(await api.get(get(), "missing"), "NOT_FOUND");
});
