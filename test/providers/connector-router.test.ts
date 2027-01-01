import assert from "node:assert/strict";
import { test } from "node:test";
import { routeSchema, type Route } from "../../src/core/connector";
import {
  buildConnectorGetRouteCode,
  buildConnectorReadCode,
  buildConnectorSearchCode,
  connectorRouter,
  parseConnectorRouteMeta,
  RouterError,
  type McpToolCaller,
} from "../../src/router";

function validRawRoute(overrides: Record<string, unknown> = {}) {
  return {
    routeId: "atlas:get:/accounts",
    providerId: "atlas",
    method: "GET",
    path: "/accounts",
    permission: "atlas:accounts:read",
    schema: {
      parameters: [{ name: "page", in: "query", schema: { type: "integer" } }],
      responses: {
        "200": {
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  accounts: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: { id: { type: "string" }, label: { type: "string" } },
                    },
                  },
                  nextPage: { type: "integer", nullable: true },
                },
              },
            },
          },
        },
      },
    },
    ...overrides,
  };
}

function mcpResult(result: unknown) {
  return { structuredContent: { result, error: null, logs: [], latency_ms: 5 } };
}

test("parseConnectorRouteMeta binds valid static GET route with page pagination", () => {
  const parsed = parseConnectorRouteMeta(validRawRoute(), "atlas");
  assert.ok(parsed);
  assert.deepEqual(routeSchema.parse(parsed), {
    service: "atlas",
    routeId: "atlas:get:/accounts",
    method: "GET",
    path: "/accounts",
    fields: ["accounts", "id", "label", "nextPage"],
    permission: "atlas:accounts:read",
  });
});

test("parseConnectorRouteMeta supports scopes, auth_policy, and JSON Schema type array/anyOf", () => {
  const fromScopes = parseConnectorRouteMeta(
    validRawRoute({
      permission: undefined,
      scopes: ["read:accounts", "read:meta"],
      schema: {
        parameters: [{ name: "page", in: "query", schema: { type: "integer" } }],
        responses: {
          "200": {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    items: { type: "array", items: { type: "object", properties: { id: { type: "string" } } } },
                    nextPage: { type: ["integer", "null"] },
                  },
                },
              },
            },
          },
        },
      },
    }),
    "atlas",
  );
  assert.equal(fromScopes?.permission, "read:accounts read:meta");

  const fromAuthPolicy = parseConnectorRouteMeta(
    validRawRoute({
      permission: undefined,
      auth_policy: "managed",
      schema: {
        parameters: [{ name: "page", in: "query", schema: { type: "integer" } }],
        responses: {
          "200": {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    items: { type: "array", items: { type: "object", properties: { id: { type: "string" } } } },
                    nextPage: { anyOf: [{ type: "integer" }, { type: "null" }] },
                  },
                },
              },
            },
          },
        },
      },
    }),
    "atlas",
  );
  assert.equal(fromAuthPolicy?.permission, "managed");
});

test("parseConnectorRouteMeta rejects non-GET, wrong service, dynamic paths, missing permissions, and bad schemas", () => {
  assert.equal(parseConnectorRouteMeta(validRawRoute({ method: "POST" }), "atlas"), null);
  assert.equal(parseConnectorRouteMeta(validRawRoute({ providerId: "other" }), "atlas"), null);
  assert.equal(parseConnectorRouteMeta(validRawRoute({ deprecated: true }), "atlas"), null);
  assert.equal(parseConnectorRouteMeta(validRawRoute({ routeId: "other:get:/accounts" }), "atlas"), null);
  assert.equal(parseConnectorRouteMeta(validRawRoute({ path: "/users/{id}", routeId: "atlas:get:/users/{id}" }), "atlas"), null);
  assert.equal(parseConnectorRouteMeta(validRawRoute({ path: "/users/:id", routeId: "atlas:get:/users/:id" }), "atlas"), null);
  assert.equal(parseConnectorRouteMeta(validRawRoute({ path: "/orgs/*/members", routeId: "atlas:get:/orgs/*/members" }), "atlas"), null);
  assert.equal(parseConnectorRouteMeta(validRawRoute({ path: "/accounts?active=1", routeId: "atlas:get:/accounts?active=1" }), "atlas"), null);
  assert.equal(parseConnectorRouteMeta(validRawRoute({ permission: undefined }), "atlas"), null);
  assert.equal(parseConnectorRouteMeta(validRawRoute({ schema: undefined }), "atlas"), null);
  // Missing page parameter
  assert.equal(
    parseConnectorRouteMeta(validRawRoute({ schema: { parameters: [], responses: {} } }), "atlas"),
    null,
  );
  // Non-integer page parameter (cursor-only)
  assert.equal(
    parseConnectorRouteMeta(
      validRawRoute({
        schema: {
          parameters: [{ name: "page", in: "query", schema: { type: "string" } }],
          responses: validRawRoute().schema.responses,
        },
      }),
      "atlas",
    ),
    null,
  );
  // Extra required query param that read(route, page) does not supply
  assert.equal(
    parseConnectorRouteMeta(
      validRawRoute({
        schema: {
          parameters: [
            { name: "page", in: "query", schema: { type: "integer" } },
            { name: "tenant", in: "query", required: true, schema: { type: "string" } },
          ],
          responses: validRawRoute().schema.responses,
        },
      }),
      "atlas",
    ),
    null,
  );
  // No nullable integer pagination field in response schema
  assert.equal(
    parseConnectorRouteMeta(
      validRawRoute({
        schema: {
          parameters: [{ name: "page", in: "query", schema: { type: "integer" } }],
          responses: {
            "200": {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      accounts: { type: "array", items: { type: "object", properties: { id: { type: "string" } } } },
                      nextCursor: { type: "string", nullable: true },
                    },
                  },
                },
              },
            },
          },
        },
      }),
      "atlas",
    ),
    null,
  );
  // Array items missing properties
  assert.equal(
    parseConnectorRouteMeta(
      validRawRoute({
        schema: {
          parameters: [{ name: "page", in: "query", schema: { type: "integer" } }],
          responses: {
            "200": {
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      accounts: { type: "array", items: { type: "string" } },
                      nextPage: { type: "integer", nullable: true },
                    },
                  },
                },
              },
            },
          },
        },
      }),
      "atlas",
    ),
    null,
  );
});

test("connectorRouter.search filters invalid candidates, deduplicates, and sorts routes", async () => {
  const grants = validRawRoute({
    routeId: "atlas:get:/grants",
    path: "/grants",
    permission: "atlas:grants:read",
  });
  const caller: McpToolCaller = {
    async callTool(name, args) {
      assert.equal(name, "search");
      assert.ok(args.code.includes("produck.search"));
      assert.ok(args.code.includes("produck.getRoute"));
      return mcpResult({
        routes: [
          grants,
          validRawRoute({ path: "/users/{id}", routeId: "atlas:get:/users/{id}" }),
          validRawRoute({ providerId: "evil" }),
          validRawRoute(),
          validRawRoute(),
        ],
      });
    },
    async close() {},
  };

  const router = connectorRouter({ caller });
  const routes = await router.search("atlas");
  assert.deepEqual(
    routes.map((r) => r.routeId),
    ["atlas:get:/accounts", "atlas:get:/grants"],
  );
});

test("connectorRouter.read re-verifies binding and returns status, truncated, and body", async () => {
  const seen: Array<{ name: string; code: string }> = [];
  const caller: McpToolCaller = {
    async callTool(name, args) {
      seen.push({ name, code: args.code });
      if (name === "search") return mcpResult(validRawRoute());
      return mcpResult({
        route_id: "atlas:get:/accounts",
        status: 200,
        body_truncated: true,
        body: { accounts: [{ id: "a-1" }], nextPage: null },
      });
    },
    async close() {},
  };

  const route: Route = {
    service: "atlas",
    routeId: "atlas:get:/accounts",
    method: "GET",
    path: "/accounts",
    fields: ["accounts", "id", "nextPage"],
    permission: "atlas:accounts:read",
  };
  const router = connectorRouter({ caller });
  const res = await router.read(route, 2);
  assert.deepEqual(res, {
    status: 200,
    truncated: true,
    body: { accounts: [{ id: "a-1" }], nextPage: null },
  });
  assert.equal(seen.length, 2);
  assert.equal(seen[0]?.name, "search");
  assert.equal(seen[1]?.name, "execute");
  assert.ok(seen[1]?.code.includes('"query":{"page":2}'));
});

test("connectorRouter.read rejects permission drift, dropped fields, and out-of-range pages before calling execute", async () => {
  let executed = 0;
  const caller: McpToolCaller = {
    async callTool(name) {
      if (name === "execute") executed++;
      return mcpResult(validRawRoute({ permission: "atlas:admin:read" }));
    },
    async close() {},
  };

  const route: Route = {
    service: "atlas",
    routeId: "atlas:get:/accounts",
    method: "GET",
    path: "/accounts",
    fields: ["accounts", "id", "nextPage"],
    permission: "atlas:accounts:read",
  };
  const router = connectorRouter({ caller });
  await assert.rejects(() => router.read(route, 1), (err: unknown) => err instanceof RouterError && err.code === "invalid_route");
  await assert.rejects(() => router.read(route, 0), (err: unknown) => err instanceof RouterError && err.code === "invalid_params");
  await assert.rejects(() => router.read(route, 51), (err: unknown) => err instanceof RouterError && err.code === "invalid_params");
  assert.equal(executed, 0);

  const droppedCaller: McpToolCaller = {
    async callTool(name) {
      if (name === "execute") executed++;
      return mcpResult(validRawRoute());
    },
    async close() {},
  };
  const droppedRouter = connectorRouter({ caller: droppedCaller });
  await assert.rejects(
    () => droppedRouter.read({ ...route, fields: [...route.fields, "missingField"] }, 1),
    (err: unknown) => err instanceof RouterError && err.code === "invalid_route",
  );
  assert.equal(executed, 0);
});

test("connectorRouter enforces timeout and redacts API keys in errors", async () => {
  const secret = "pk_live_connector_secret_123456";
  const stalledCaller: McpToolCaller = {
    async callTool() {
      return new Promise(() => {});
    },
    async close() {},
  };
  await assert.rejects(
    () => connectorRouter({ caller: stalledCaller, timeoutMs: 25 }).search("atlas"),
    (err: unknown) => err instanceof RouterError && err.code === "timeout",
  );

  const leakyCaller: McpToolCaller = {
    async callTool() {
      throw new Error(`failed with ${secret}`);
    },
    async close() {},
  };
  await assert.rejects(
    () => connectorRouter({ caller: leakyCaller, apiKey: secret }).search("atlas"),
    (err: unknown) => err instanceof RouterError && !err.message.includes(secret) && err.message.includes("<redacted>"),
  );
});

test("connector code builders serialize safely with JSON.stringify", () => {
  assert.ok(buildConnectorSearchCode("atlas").includes('"atlas"'));
  assert.ok(buildConnectorGetRouteCode("atlas:get:/accounts").includes('"atlas:get:/accounts"'));
  assert.equal(
    buildConnectorReadCode("atlas:get:/accounts", 1),
    'async () => { return await produck.call({"route_id":"atlas:get:/accounts","query":{"page":1}}); }',
  );
});
