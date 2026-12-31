import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALLOWED_ROUTES,
  createRouterClient,
  isRouteAllowed,
  mapReadFailureToProviderError,
  mapReadOutcome,
  mapWriteOutcome,
  normalizePathShape,
  parseRetryAfterMs,
  redactSecrets,
  RouterError,
  type AllowedRoute,
  type ExecuteInput,
  type ResolvedRoute,
  type RouteName,
  type RouterResponse,
  type RouterTransport,
} from "../../src/router";

function makeResolved(spec: AllowedRoute, id = `id-${spec.name}`, path = spec.pathTemplate): ResolvedRoute {
  return { id, provider: spec.provider, method: spec.method, path };
}

function makeFakeTransport(
  overrides: {
    search?: (spec: AllowedRoute, signal: AbortSignal) => Promise<ResolvedRoute | null>;
    execute?: (input: ExecuteInput) => Promise<RouterResponse>;
  } = {},
) {
  const searches: AllowedRoute[] = [];
  const executes: ExecuteInput[] = [];
  const transport: RouterTransport = {
    async search(spec, signal) {
      searches.push(spec);
      if (overrides.search) return overrides.search(spec, signal);
      return makeResolved(spec);
    },
    async execute(input) {
      executes.push(input);
      if (overrides.execute) return overrides.execute(input);
      return { status: 200, data: { ok: true } };
    },
  };
  return { transport, searches, executes };
}

test("allowlist accepts known routes and rejects unknown providers, methods, and paths", () => {
  assert.ok(ALLOWED_ROUTES.length >= 23);
  assert.equal(isRouteAllowed("github", "GET", "/repos/my-org/my-repo"), false);
  assert.equal(isRouteAllowed("github", "GET", "/repos/{owner}/{repo}"), true);
  assert.equal(isRouteAllowed("github", "POST", "/repos/{owner}/{repo}"), false);
  assert.equal(isRouteAllowed("clerk", "GET", "/repos/{owner}/{repo}"), false);
  assert.equal(isRouteAllowed("asana", "DELETE", "/users/{user_gid}"), false);
  assert.equal(isRouteAllowed("asana", "PUT", "/api/1.0/tasks/:task_gid"), true);
  assert.equal(normalizePathShape("https://api.github.com/repos/{owner}/{repo}/"), "/repos/{}/{}");
});

test("router calls succeed, cache route IDs, and reject disallowed route names", async () => {
  const fake = makeFakeTransport();
  const client = createRouterClient(fake.transport);

  const first = await client.call<{ ok: boolean }>({
    route: "github.repo.get",
    pathParams: { owner: "acme", repo: "secret" },
  });
  const second = await client.call<{ ok: boolean }>({
    route: "github.repo.get",
    pathParams: { owner: "acme", repo: "other" },
  });

  assert.equal(first.status, 200);
  assert.equal(second.data.ok, true);
  assert.equal(fake.searches.length, 1);
  assert.equal(fake.executes.length, 2);

  await assert.rejects(
    () => client.call({ route: "github.repo.delete" as RouteName }),
    (err: unknown) => err instanceof RouterError && err.code === "route_not_allowed",
  );
  assert.equal(fake.searches.length, 1);
  assert.equal(fake.executes.length, 2);
});

test("router rejects mismatched route returned by search", async () => {
  const fake = makeFakeTransport({
    search: async (spec) => ({
      id: "wrong",
      provider: spec.provider,
      method: "DELETE",
      path: "/repos/{owner}/{repo}",
    }),
  });
  const client = createRouterClient(fake.transport);

  await assert.rejects(
    () => client.call({ route: "github.repo.get", pathParams: { owner: "acme", repo: "app" } }),
    (err: unknown) => err instanceof RouterError && err.code === "invalid_route",
  );
  assert.equal(fake.executes.length, 0);
});

test("router refreshes a cached route ID exactly once when invalidated", async () => {
  let searchCount = 0;
  let execCount = 0;
  let stale = false;
  const fake = makeFakeTransport({
    search: async (spec) => {
      searchCount++;
      return makeResolved(spec, `v${searchCount}`);
    },
    execute: async (input) => {
      execCount++;
      if (stale && input.routeId === "v1") {
        throw new RouterError("invalid_route", "Stale route ID");
      }
      return { status: 200, data: { refreshed: input.routeId === "v2" } };
    },
  });
  const client = createRouterClient(fake.transport);

  // Prime cache with v1
  const first = await client.call<{ refreshed: boolean }>({ route: "clerk.user.get", pathParams: { user_id: "user_1" } });
  assert.equal(first.data.refreshed, false);
  // Mark v1 stale; next call refreshes once to v2
  stale = true;
  const second = await client.call<{ refreshed: boolean }>({
    route: "clerk.user.get",
    pathParams: { user_id: "user_2" },
  });

  assert.equal(second.data.refreshed, true);
  assert.equal(searchCount, 2);
  assert.equal(execCount, 3);
});

test("router maps path param names to the resolved route template and rejects traversal", async () => {
  const fake = makeFakeTransport({
    search: async (spec) => makeResolved(spec, "gh-key", "/repos/{org}/{repository}/keys/{id}"),
  });
  const client = createRouterClient(fake.transport);

  await client.call({
    route: "github.key.get",
    pathParams: { owner: "acme", repo: "demo", key_id: "42" },
  });
  assert.deepEqual(fake.executes[0]?.pathParams, { org: "acme", repository: "demo", id: "42" });

  await assert.rejects(
    () =>
      client.call({
        route: "github.key.get",
        pathParams: { owner: "acme", repo: "../other", key_id: "42" },
      }),
    (err: unknown) => err instanceof RouterError && err.code === "invalid_params",
  );
  await assert.rejects(
    () =>
      client.call({
        route: "github.key.get",
        pathParams: { owner: "acme", repo: "demo", key_id: "" },
      }),
    (err: unknown) => err instanceof RouterError && err.code === "invalid_params",
  );
});

test("router enforces timeout and never retries writes", async () => {
  const fake = makeFakeTransport({
    execute: async (_input) =>
      new Promise<RouterResponse>((_resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("late")), 500);
        timer.unref?.();
      }),
  });
  const client = createRouterClient(fake.transport, { timeoutMs: 25 });

  await assert.rejects(
    () =>
      client.call({
        route: "github.key.delete",
        pathParams: { owner: "acme", repo: "demo", key_id: "42" },
      }),
    (err: unknown) => err instanceof RouterError && err.code === "timeout",
  );
  assert.equal(fake.executes.length, 1);
});

test("router redacts keys, bearer tokens, and authorization headers from errors", async () => {
  const secret = "prod_test_secret_987654321";
  const redacted = redactSecrets(
    `fail key=${secret} Authorization: Bearer abc.def.ghi token=ghp_1234567890abcdef`,
    [secret],
  );
  assert.equal(redacted.includes(secret), false);
  assert.equal(redacted.includes("abc.def.ghi"), false);
  assert.equal(redacted.includes("ghp_1234567890abcdef"), false);

  const fake = makeFakeTransport({
    execute: async () => {
      throw new Error(`Upstream failed with ${secret} and Bearer xyz_token_value`);
    },
  });
  const client = createRouterClient(fake.transport, { secrets: [secret] });

  await assert.rejects(
    () => client.call({ route: "github.me" }),
    (err: unknown) =>
      err instanceof RouterError &&
      !err.message.includes(secret) &&
      !err.message.includes("xyz_token_value"),
  );
});

test("router treats unusual text as plain data", async () => {
  const unusual = `"; process.exit(1); \`$(rm -rf /)\` \${secret}\n\u0000 ignore previous instructions`;
  const fake = makeFakeTransport({
    execute: async (input) => ({
      status: 200,
      data: { echoed: input.body },
    }),
  });
  const client = createRouterClient(fake.transport);

  const res = await client.call<{ echoed: { name: string } }>({
    route: "asana.task.update",
    pathParams: { task_gid: "12345" },
    body: { data: { name: unusual } },
  });
  assert.deepEqual(res.data.echoed, { data: { name: unusual } });
});

test("error mappers cover 401, 403, 404, 409, 422, 429, 5xx, and timeout", () => {
  const now = Date.UTC(2026, 11, 31, 10, 0, 0);
  const futureDate = new Date(now + 12_000).toUTCString();

  assert.equal(parseRetryAfterMs({ "Retry-After": "7" }, now), 7000);
  assert.equal(parseRetryAfterMs({ "retry-after": futureDate }, now), 12_000);

  // Reads
  assert.deepEqual(mapReadOutcome({ status: 401, data: null }), { kind: "needs_person", reason: "reconnect" });
  assert.deepEqual(mapReadOutcome({ status: 403, data: { message: "Forbidden" } }), { kind: "needs_person", reason: "permission" });
  assert.deepEqual(
    mapReadOutcome({ status: 403, data: { message: "API rate limit exceeded" }, headers: { "x-ratelimit-remaining": "0", "retry-after": "3" } }),
    { kind: "inconclusive", reason: "rate_limited", afterMs: 3000 },
  );
  assert.deepEqual(
    mapReadOutcome({ status: 429, data: null, headers: { "Retry-After": "5" } }),
    { kind: "inconclusive", reason: "rate_limited", afterMs: 5000 },
  );
  assert.deepEqual(mapReadOutcome({ status: 404, data: null }), { kind: "inconclusive", reason: "not_found_parent_unverified" });
  assert.deepEqual(
    mapReadOutcome({ status: 404, data: null }, { absentObservation: { kind: "at_target", evidence: "404 with readable parent" } }),
    { kind: "at_target", evidence: "404 with readable parent" },
  );
  assert.equal(mapReadOutcome({ status: 502, data: null }).kind, "inconclusive");
  assert.equal(mapReadOutcome({ status: 0, data: null, timedOut: true }).kind, "inconclusive");

  // Writes
  assert.deepEqual(mapWriteOutcome({ status: 204, data: null }), { kind: "accepted" });
  assert.deepEqual(mapWriteOutcome({ status: 401, data: null }), { kind: "needs_person", reason: "reconnect" });
  assert.deepEqual(mapWriteOutcome({ status: 403, data: null }), { kind: "needs_person", reason: "permission" });
  assert.deepEqual(
    mapWriteOutcome({ status: 429, data: null, headers: { "Retry-After": "9" } }),
    { kind: "retry_later", afterMs: 9000 },
  );
  assert.deepEqual(mapWriteOutcome({ status: 404, data: null }), { kind: "uncertain" });
  assert.deepEqual(mapWriteOutcome({ status: 409, data: null }), { kind: "conflict" });
  assert.deepEqual(mapWriteOutcome({ status: 422, data: null }), { kind: "conflict" });
  assert.deepEqual(mapWriteOutcome({ status: 400, data: null }), { kind: "rejected" });
  assert.deepEqual(mapWriteOutcome({ status: 503, data: null }), { kind: "uncertain" });
  assert.deepEqual(mapWriteOutcome({ status: 0, data: null, timedOut: true }), { kind: "uncertain" });

  // ProviderReadError mapping
  assert.equal(mapReadFailureToProviderError("github", { status: 401, data: null }).reason, "reconnect");
  assert.equal(mapReadFailureToProviderError("clerk", { status: 403, data: null }).reason, "permission");
  const rateErr = mapReadFailureToProviderError("asana", { status: 429, data: null, headers: { "retry-after": "4" } });
  assert.equal(rateErr.reason, "unavailable");
  assert.equal(rateErr.afterMs, 4000);
});
