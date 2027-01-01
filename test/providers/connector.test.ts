import assert from "node:assert/strict";
import { test } from "node:test";
import { connectorSchema, type Draft, type Route } from "../../src/core/connector";
import {
  ATLAS_EXAMPLE,
  ATLAS_EXAMPLE_DRAFT,
  ATLAS_EXAMPLE_ROUTES,
  ATLAS_EXAMPLE_SERVICE,
  CONNECTOR_INTERPRETER_VERSION,
  createAtlasExampleReader,
  runConnectorChecks,
  runConnectorScan,
  validateConnectorDraft,
  type ConnectorReader,
} from "../../src/providers";

test("atlas two-page example runs without AI and produces a complete schema-valid result", async () => {
  const fixedTime = new Date("2027-01-01T06:00:00.000Z");
  const checks = await runConnectorChecks(ATLAS_EXAMPLE.service, ATLAS_EXAMPLE.routes, ATLAS_EXAMPLE.draft);
  assert.ok(checks.length >= 10);
  assert.ok(checks.every((c) => c.passed), `Failed checks: ${JSON.stringify(checks.filter((c) => !c.passed))}`);

  const result = await runConnectorScan(
    createAtlasExampleReader(),
    ATLAS_EXAMPLE_SERVICE,
    ATLAS_EXAMPLE_ROUTES,
    ATLAS_EXAMPLE_DRAFT,
    { now: () => fixedTime },
  );
  assert.deepEqual(result, {
    time: "2027-01-01T06:00:00.000Z",
    complete: true,
    accounts: ["acct-1", "acct-2", "acct-3"],
    access: [
      { id: "grant-1", account: "acct-1" },
      { id: "grant-2", account: "acct-2" },
    ],
    gaps: [],
  });

  const validated = connectorSchema.parse({
    id: "00000000-0000-4000-8000-000000000008",
    hash: "a".repeat(64),
    service: ATLAS_EXAMPLE_SERVICE,
    simulated: true,
    approved: true,
    routes: ATLAS_EXAMPLE_ROUTES,
    draft: ATLAS_EXAMPLE_DRAFT,
    tests: checks,
    gaps: [],
    result,
  });
  assert.equal(validated.result?.complete, true);
  assert.equal(CONNECTOR_INTERPRETER_VERSION, "1");
});

test("validateConnectorDraft rejects mismatched services, duplicate routes, and undeclared fields", () => {
  assert.throws(() => validateConnectorDraft("other", ATLAS_EXAMPLE_ROUTES, ATLAS_EXAMPLE_DRAFT));
  assert.throws(() =>
    validateConnectorDraft(ATLAS_EXAMPLE_SERVICE, [ATLAS_EXAMPLE_ROUTES[0]!, ATLAS_EXAMPLE_ROUTES[0]!], ATLAS_EXAMPLE_DRAFT),
  );
  assert.throws(() =>
    validateConnectorDraft(ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, {
      ...ATLAS_EXAMPLE_DRAFT,
      access: { ...ATLAS_EXAMPLE_DRAFT.access, routeId: ATLAS_EXAMPLE_ROUTES[0]!.routeId },
    }),
  );
  assert.throws(() =>
    validateConnectorDraft(ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, {
      ...ATLAS_EXAMPLE_DRAFT,
      accounts: { ...ATLAS_EXAMPLE_DRAFT.accounts, id: "unknownField" },
    }),
  );
  assert.throws(() =>
    validateConnectorDraft(ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, {
      ...ATLAS_EXAMPLE_DRAFT,
      access: { ...ATLAS_EXAMPLE_DRAFT.access, account: "id" },
    }),
  );
  const badDraft = {
    ...ATLAS_EXAMPLE_DRAFT,
    accounts: { ...ATLAS_EXAMPLE_DRAFT.accounts, id: "constructor" },
  } as Draft;
  assert.throws(() => validateConnectorDraft(ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, badDraft));
});

test("runConnectorChecks reports schema-mapping failure cleanly without throwing", async () => {
  const checks = await runConnectorChecks(ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, {
    ...ATLAS_EXAMPLE_DRAFT,
    accounts: { ...ATLAS_EXAMPLE_DRAFT.accounts, next: "missingNext" },
  });
  assert.deepEqual(checks, [{ name: "schema-mapping", passed: false }]);
});

test("runConnectorScan accepts empty complete list with explicit terminal null", async () => {
  const reader: ConnectorReader = {
    async read(route: Route) {
      if (route.routeId === "atlas:get:/accounts") {
        return { status: 200, truncated: false, body: { accounts: [], nextPage: null } };
      }
      return { status: 200, truncated: false, body: { grants: [], nextPage: null } };
    },
  };
  const result = await runConnectorScan(reader, ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, ATLAS_EXAMPLE_DRAFT);
  assert.equal(result.complete, true);
  assert.deepEqual(result.accounts, []);
  assert.deepEqual(result.access, []);
  assert.deepEqual(result.gaps, []);
});

test("runConnectorScan rejects missing terminal null, numeric/string duplicate IDs, and envelope error flags", async () => {
  const missingNull: ConnectorReader = {
    async read(route) {
      if (route.routeId === "atlas:get:/accounts") {
        return { status: 200, truncated: false, body: { accounts: [{ id: "a-1" }] } };
      }
      return { status: 200, truncated: false, body: { grants: [], nextPage: null } };
    },
  };
  const r1 = await runConnectorScan(missingNull, ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, ATLAS_EXAMPLE_DRAFT);
  assert.equal(r1.complete, false);
  assert.deepEqual(r1.accounts, []);
  assert.ok(r1.gaps.some((g) => g.includes("nextPage")));

  const dupAcrossTypes: ConnectorReader = {
    async read(route, page) {
      if (route.routeId === "atlas:get:/accounts") {
        return page === 1
          ? { status: 200, truncated: false, body: { accounts: [{ id: 101 }], nextPage: 2 } }
          : { status: 200, truncated: false, body: { accounts: [{ id: "101" }], nextPage: null } };
      }
      return { status: 200, truncated: false, body: { grants: [], nextPage: null } };
    },
  };
  const r2 = await runConnectorScan(dupAcrossTypes, ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, ATLAS_EXAMPLE_DRAFT);
  assert.equal(r2.complete, false);
  assert.deepEqual(r2.accounts, []);
  assert.ok(r2.gaps.some((g) => g.includes("duplicate")));

  const softError: ConnectorReader = {
    async read(route) {
      if (route.routeId === "atlas:get:/accounts") {
        return { status: 200, truncated: false, body: { accounts: [{ id: "a-1" }], nextPage: null, incomplete_results: true } };
      }
      return { status: 200, truncated: false, body: { grants: [], nextPage: null } };
    },
  };
  const r3 = await runConnectorScan(softError, ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, ATLAS_EXAMPLE_DRAFT);
  assert.equal(r3.complete, false);
  assert.deepEqual(r3.accounts, []);
  assert.ok(r3.gaps.length === 1);
});

test("runConnectorScan fails closed per source on 5xx, timeout, truncation, and page bounds", async () => {
  const partialFailure: ConnectorReader = {
    async read(route) {
      if (route.routeId === "atlas:get:/accounts") {
        return { status: 200, truncated: false, body: { accounts: [{ id: "acct-1" }], nextPage: null } };
      }
      return { status: 500, truncated: false, body: { error: "boom" } };
    },
  };
  const r1 = await runConnectorScan(partialFailure, ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, ATLAS_EXAMPLE_DRAFT);
  assert.equal(r1.complete, false);
  assert.deepEqual(r1.accounts, ["acct-1"]);
  assert.deepEqual(r1.access, []);
  assert.ok(r1.gaps.some((g) => g.includes("HTTP 500")));

  let accountCalls = 0;
  const endless: ConnectorReader = {
    async read(route, page) {
      if (route.routeId === "atlas:get:/accounts") {
        accountCalls++;
        return { status: 200, truncated: false, body: { accounts: [{ id: `acct-${page}` }], nextPage: page + 1 } };
      }
      return { status: 200, truncated: false, body: { grants: [], nextPage: null } };
    },
  };
  const r2 = await runConnectorScan(endless, ATLAS_EXAMPLE_SERVICE, ATLAS_EXAMPLE_ROUTES, ATLAS_EXAMPLE_DRAFT, {
    maxPages: 3,
  });
  assert.equal(accountCalls, 3);
  assert.equal(r2.complete, false);
  assert.deepEqual(r2.accounts, []);
  assert.ok(r2.gaps.some((g) => g.includes("page limit")));

  const truncatedAndTimeout: ConnectorReader = {
    async read(route) {
      if (route.routeId === "atlas:get:/accounts") {
        return { status: 200, truncated: true, body: { accounts: [], nextPage: null } };
      }
      throw new Error("timeout");
    },
  };
  const r3 = await runConnectorScan(
    truncatedAndTimeout,
    ATLAS_EXAMPLE_SERVICE,
    ATLAS_EXAMPLE_ROUTES,
    ATLAS_EXAMPLE_DRAFT,
  );
  assert.equal(r3.complete, false);
  assert.equal(r3.gaps.length, 2);
});
