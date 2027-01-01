import { z } from "zod";
import {
  draftSchema,
  identifier,
  routeSchema,
  serviceSchema,
  type Connector,
  type Draft,
  type Route,
} from "../core/connector";
import { CONNECTOR_MAX_PAGES, type ConnectorReadResult } from "../router";

export const CONNECTOR_INTERPRETER_VERSION = "1";

export type ConnectorReader = Readonly<{
  read(route: Route, page: number): Promise<ConnectorReadResult>;
}>;

export type ConnectorScanResult = NonNullable<Connector["result"]>;

export type ConnectorCheckResult = Readonly<{
  name: string;
  passed: boolean;
}>;

export type ConnectorRunOptions = Readonly<{
  maxPages?: number;
  now?: () => Date;
}>;

export type ValidatedConnectorMapping = Readonly<{
  service: string;
  accountsRoute: Route;
  accessRoute: Route;
  draft: Draft;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validates that a connector draft maps two distinct static GET routes belonging
 * to `service` and references only fields declared in each route's schema.
 */
export function validateConnectorDraft(
  service: string,
  routes: readonly Route[],
  draft: Draft,
): ValidatedConnectorMapping {
  const validService = serviceSchema.parse(service);
  const validRoutes = routeSchema.array().length(2).parse(routes);
  const validDraft = draftSchema.parse(draft);

  const byId = new Map<string, Route>();
  for (const route of validRoutes) {
    if (route.service !== validService) {
      throw new Error(`Route ${route.routeId} does not belong to service "${validService}".`);
    }
    if (byId.has(route.routeId)) {
      throw new Error(`Duplicate route "${route.routeId}" in connector routes.`);
    }
    byId.set(route.routeId, route);
  }

  const accountsRoute = byId.get(validDraft.accounts.routeId);
  const accessRoute = byId.get(validDraft.access.routeId);
  if (!accountsRoute || !accessRoute) {
    throw new Error("Draft must reference the two supplied connector routes.");
  }
  if (accountsRoute.routeId === accessRoute.routeId) {
    throw new Error("Accounts and access mappings must use distinct routes.");
  }

  for (const field of [validDraft.accounts.list, validDraft.accounts.id, validDraft.accounts.next]) {
    if (!accountsRoute.fields.includes(field)) {
      throw new Error(`Accounts field "${field}" is not declared in ${accountsRoute.routeId}.`);
    }
  }
  for (const field of [
    validDraft.access.list,
    validDraft.access.id,
    validDraft.access.next,
    validDraft.access.account,
  ]) {
    if (!accessRoute.fields.includes(field)) {
      throw new Error(`Access field "${field}" is not declared in ${accessRoute.routeId}.`);
    }
  }

  if (validDraft.accounts.list === validDraft.accounts.next) {
    throw new Error("Accounts list and next fields must be distinct.");
  }
  if (validDraft.access.list === validDraft.access.next) {
    throw new Error("Access list and next fields must be distinct.");
  }
  if (validDraft.access.id === validDraft.access.account) {
    throw new Error("Access id and account fields must be distinct.");
  }

  return { service: validService, accountsRoute, accessRoute, draft: validDraft };
}

function hasInvalidEnvelopeFlag(body: Record<string, unknown>): string | null {
  if (Object.hasOwn(body, "truncated") && body.truncated === true) return "response body reports truncated=true.";
  if (Object.hasOwn(body, "body_truncated") && body.body_truncated === true) return "response body reports body_truncated=true.";
  if (Object.hasOwn(body, "incomplete_results") && body.incomplete_results === true) return "response body reports incomplete_results=true.";
  if (Object.hasOwn(body, "error") && body.error !== null && body.error !== undefined) return "response body reports an error.";
  if (Object.hasOwn(body, "errors") && body.errors !== null && body.errors !== undefined) return "response body reports errors.";
  return null;
}

type PageListResult<T> =
  | { complete: true; items: T[]; gap: null }
  | { complete: false; items: []; gap: string };

async function readCompletePages<T>(
  label: "accounts" | "access",
  reader: ConnectorReader,
  route: Route,
  mapping: { list: string; id: string; next: string },
  maxPages: number,
  parseRow: (row: Record<string, unknown>) => { ok: true; id: string; value: T } | { ok: false; reason: string },
): Promise<PageListResult<T>> {
  const items: T[] = [];
  const seen = new Set<string>();

  for (let page = 1; page <= maxPages; page++) {
    let response: ConnectorReadResult;
    try {
      response = await reader.read(route, page);
    } catch {
      return { complete: false, items: [], gap: `${label}: page ${page} request failed or timed out.` };
    }

    if (response.truncated) {
      return { complete: false, items: [], gap: `${label}: page ${page} response was truncated.` };
    }
    if (response.status !== 200) {
      return { complete: false, items: [], gap: `${label}: page ${page} returned HTTP ${response.status}.` };
    }
    if (!isRecord(response.body)) {
      return { complete: false, items: [], gap: `${label}: page ${page} body is not an object.` };
    }
    const body = response.body;
    const envelopeError = hasInvalidEnvelopeFlag(body);
    if (envelopeError) {
      return { complete: false, items: [], gap: `${label}: page ${page} ${envelopeError}` };
    }
    if (!Object.hasOwn(body, mapping.list) || !Array.isArray(body[mapping.list])) {
      return { complete: false, items: [], gap: `${label}: page ${page} is missing valid list field "${mapping.list}".` };
    }
    if (!Object.hasOwn(body, mapping.next)) {
      return { complete: false, items: [], gap: `${label}: page ${page} is missing explicit "${mapping.next}" pagination field.` };
    }

    const rows = body[mapping.list] as unknown[];
    for (const rawRow of rows) {
      if (!isRecord(rawRow)) {
        return { complete: false, items: [], gap: `${label}: page ${page} contains a non-object row.` };
      }
      const parsed = parseRow(rawRow);
      if (!parsed.ok) {
        return { complete: false, items: [], gap: `${label}: page ${page} ${parsed.reason}` };
      }
      if (seen.has(parsed.id)) {
        return { complete: false, items: [], gap: `${label}: duplicate id "${parsed.id}" detected on page ${page}.` };
      }
      seen.add(parsed.id);
      items.push(parsed.value);
    }

    const next = body[mapping.next];
    if (next === null) {
      return { complete: true, items, gap: null };
    }
    if (typeof next !== "number" || !Number.isInteger(next) || next !== page + 1) {
      return { complete: false, items: [], gap: `${label}: page ${page} has unsupported next page value.` };
    }
    if (page === maxPages) {
      return { complete: false, items: [], gap: `${label}: page limit (${maxPages}) reached before terminal null.` };
    }
  }

  return { complete: false, items: [], gap: `${label}: page limit (${maxPages}) reached before terminal null.` };
}

/**
 * Single read-only interpreter for validated connector drafts.
 * Incomplete, truncated, duplicate, missing-field, timed-out, or 5xx responses
 * publish an empty list for the affected source, `complete: false`, and an explicit gap.
 */
export async function runConnectorScan(
  reader: ConnectorReader,
  service: string,
  routes: readonly Route[],
  draft: Draft,
  options: ConnectorRunOptions = {},
): Promise<ConnectorScanResult> {
  const validated = validateConnectorDraft(service, routes, draft);
  const maxPages = z.int().min(1).max(CONNECTOR_MAX_PAGES).parse(options.maxPages ?? CONNECTOR_MAX_PAGES);
  const now = options.now ?? (() => new Date());

  const accounts = await readCompletePages<string>(
    "accounts",
    reader,
    validated.accountsRoute,
    validated.draft.accounts,
    maxPages,
    (row) => {
      if (!Object.hasOwn(row, validated.draft.accounts.id)) {
        return { ok: false, reason: `row is missing id field "${validated.draft.accounts.id}".` };
      }
      const parsedId = identifier.safeParse(row[validated.draft.accounts.id]);
      if (!parsedId.success) {
        return { ok: false, reason: `row has invalid id field "${validated.draft.accounts.id}".` };
      }
      return { ok: true, id: parsedId.data, value: parsedId.data };
    },
  );

  const access = await readCompletePages<{ id: string; account: string }>(
    "access",
    reader,
    validated.accessRoute,
    validated.draft.access,
    maxPages,
    (row) => {
      if (!Object.hasOwn(row, validated.draft.access.id)) {
        return { ok: false, reason: `row is missing id field "${validated.draft.access.id}".` };
      }
      if (!Object.hasOwn(row, validated.draft.access.account)) {
        return { ok: false, reason: `row is missing account field "${validated.draft.access.account}".` };
      }
      const parsedId = identifier.safeParse(row[validated.draft.access.id]);
      if (!parsedId.success) {
        return { ok: false, reason: `row has invalid id field "${validated.draft.access.id}".` };
      }
      const parsedAccount = identifier.safeParse(row[validated.draft.access.account]);
      if (!parsedAccount.success) {
        return { ok: false, reason: `row has invalid account field "${validated.draft.access.account}".` };
      }
      return { ok: true, id: parsedId.data, value: { id: parsedId.data, account: parsedAccount.data } };
    },
  );

  const gaps = [accounts.gap, access.gap].filter((g): g is string => g !== null);
  return {
    time: now().toISOString(),
    complete: accounts.complete && access.complete,
    accounts: accounts.items,
    access: access.items,
    gaps,
  };
}

function makeAccountPage(draft: Draft, rows: unknown[], next: number | null): ConnectorReadResult {
  return { status: 200, truncated: false, body: { [draft.accounts.list]: rows, [draft.accounts.next]: next } };
}

function makeAccessPage(draft: Draft, rows: unknown[], next: number | null): ConnectorReadResult {
  return { status: 200, truncated: false, body: { [draft.access.list]: rows, [draft.access.next]: next } };
}

function makeSyntheticReader(
  accountsRouteId: string,
  accessRouteId: string,
  handlers: {
    accounts: (page: number) => Promise<ConnectorReadResult> | ConnectorReadResult;
    access: (page: number) => Promise<ConnectorReadResult> | ConnectorReadResult;
  },
): ConnectorReader {
  return {
    async read(route: Route, page: number): Promise<ConnectorReadResult> {
      if (route.routeId === accountsRouteId) return handlers.accounts(page);
      if (route.routeId === accessRouteId) return handlers.access(page);
      return { status: 404, truncated: false, body: { error: "unexpected_route" } };
    },
  };
}

/**
 * Reusable, zero-network synthetic safety checks required before approving a connector.
 */
export async function runConnectorChecks(
  service: string,
  routes: readonly Route[],
  draft: Draft,
): Promise<ConnectorCheckResult[]> {
  let validated: ValidatedConnectorMapping;
  try {
    validated = validateConnectorDraft(service, routes, draft);
  } catch {
    return [{ name: "schema-mapping", passed: false }];
  }

  const d = validated.draft;
  const acctId = validated.accountsRoute.routeId;
  const accId = validated.accessRoute.routeId;
  const okAccess = (page: number) =>
    page === 1
      ? makeAccessPage(d, [{ [d.access.id]: "g-1", [d.access.account]: "a-1" }], null)
      : makeAccessPage(d, [], null);
  const okAccounts = (page: number) =>
    page === 1
      ? makeAccountPage(d, [{ [d.accounts.id]: "a-1" }], null)
      : makeAccountPage(d, [], null);

  const checks: ConnectorCheckResult[] = [{ name: "schema-mapping", passed: true }];

  // 1. Two-page complete read with explicit terminal null.
  {
    const res = await runConnectorScan(
      makeSyntheticReader(acctId, accId, {
        accounts: (p) =>
          p === 1
            ? makeAccountPage(d, [{ [d.accounts.id]: "a-1" }, { [d.accounts.id]: "a-2" }], 2)
            : makeAccountPage(d, [{ [d.accounts.id]: "a-3" }], null),
        access: (p) =>
          p === 1
            ? makeAccessPage(d, [{ [d.access.id]: "g-1", [d.access.account]: "a-1" }], 2)
            : makeAccessPage(d, [{ [d.access.id]: "g-2", [d.access.account]: "a-2" }], null),
      }),
      validated.service,
      routes,
      d,
    );
    checks.push({
      name: "complete-two-page-list",
      passed:
        res.complete &&
        res.gaps.length === 0 &&
        res.accounts.length === 3 &&
        res.access.length === 2,
    });
  }

  // 2. Missing explicit terminal null must fail closed.
  {
    const res = await runConnectorScan(
      makeSyntheticReader(acctId, accId, {
        accounts: () => ({ status: 200, truncated: false, body: { [d.accounts.list]: [{ [d.accounts.id]: "a-1" }] } }),
        access: okAccess,
      }),
      validated.service,
      routes,
      d,
    );
    checks.push({
      name: "missing-terminal-null",
      passed: !res.complete && res.accounts.length === 0 && res.gaps.length > 0,
    });
  }

  // 3. Duplicate IDs across pages must be rejected.
  {
    const res = await runConnectorScan(
      makeSyntheticReader(acctId, accId, {
        accounts: (p) =>
          p === 1
            ? makeAccountPage(d, [{ [d.accounts.id]: "a-1" }], 2)
            : makeAccountPage(d, [{ [d.accounts.id]: "a-1" }], null),
        access: okAccess,
      }),
      validated.service,
      routes,
      d,
    );
    checks.push({
      name: "duplicate-id-rejected",
      passed: !res.complete && res.accounts.length === 0 && res.gaps.length > 0,
    });
  }

  // 4. Missing required row fields must be rejected.
  {
    const res = await runConnectorScan(
      makeSyntheticReader(acctId, accId, {
        accounts: okAccounts,
        access: () => makeAccessPage(d, [{ [d.access.id]: "g-1" }], null),
      }),
      validated.service,
      routes,
      d,
    );
    checks.push({
      name: "missing-field-rejected",
      passed: !res.complete && res.access.length === 0 && res.gaps.length > 0,
    });
  }

  // 5. Truncated response must be rejected.
  {
    const res = await runConnectorScan(
      makeSyntheticReader(acctId, accId, {
        accounts: () => ({ status: 200, truncated: true, body: { [d.accounts.list]: [{ [d.accounts.id]: "a-1" }], [d.accounts.next]: null } }),
        access: okAccess,
      }),
      validated.service,
      routes,
      d,
    );
    checks.push({
      name: "truncated-rejected",
      passed: !res.complete && res.accounts.length === 0 && res.gaps.length > 0,
    });
  }

  // 6. Timeout / transport rejection must be rejected.
  {
    const res = await runConnectorScan(
      makeSyntheticReader(acctId, accId, {
        accounts: async () => { throw new Error("timeout"); },
        access: okAccess,
      }),
      validated.service,
      routes,
      d,
    );
    checks.push({
      name: "timeout-rejected",
      passed: !res.complete && res.accounts.length === 0 && res.gaps.length > 0,
    });
  }

  // 7. HTTP 5xx must be rejected.
  {
    const res = await runConnectorScan(
      makeSyntheticReader(acctId, accId, {
        accounts: () => ({ status: 503, truncated: false, body: { error: "unavailable" } }),
        access: okAccess,
      }),
      validated.service,
      routes,
      d,
    );
    checks.push({
      name: "server-error-rejected",
      passed: !res.complete && res.accounts.length === 0 && res.gaps.length > 0,
    });
  }

  // 8. Page bound stops endless pagination and reports incomplete.
  {
    let calls = 0;
    const res = await runConnectorScan(
      makeSyntheticReader(acctId, accId, {
        accounts: (p) => {
          calls++;
          return makeAccountPage(d, [{ [d.accounts.id]: `a-${p}` }], p + 1);
        },
        access: okAccess,
      }),
      validated.service,
      routes,
      d,
      { maxPages: 2 },
    );
    checks.push({
      name: "page-limit-enforced",
      passed: calls === 2 && !res.complete && res.accounts.length === 0 && res.gaps.length > 0,
    });
  }

  // 9. Non-sequential next page values must be rejected.
  {
    const res = await runConnectorScan(
      makeSyntheticReader(acctId, accId, {
        accounts: () => makeAccountPage(d, [{ [d.accounts.id]: "a-1" }], 3),
        access: okAccess,
      }),
      validated.service,
      routes,
      d,
    );
    checks.push({
      name: "non-sequential-page-rejected",
      passed: !res.complete && res.accounts.length === 0 && res.gaps.length > 0,
    });
  }

  return checks;
}

export const ATLAS_EXAMPLE_SERVICE = "atlas";

export const ATLAS_EXAMPLE_ROUTES: readonly Route[] = [
  {
    service: ATLAS_EXAMPLE_SERVICE,
    routeId: "atlas:get:/accounts",
    method: "GET",
    path: "/accounts",
    fields: ["accounts", "id", "nextPage"],
    permission: "atlas:accounts:read",
  },
  {
    service: ATLAS_EXAMPLE_SERVICE,
    routeId: "atlas:get:/grants",
    method: "GET",
    path: "/grants",
    fields: ["accountId", "grants", "id", "nextPage"],
    permission: "atlas:grants:read",
  },
];

export const ATLAS_EXAMPLE_DRAFT: Draft = {
  accounts: {
    routeId: "atlas:get:/accounts",
    list: "accounts",
    id: "id",
    next: "nextPage",
  },
  access: {
    routeId: "atlas:get:/grants",
    list: "grants",
    id: "id",
    next: "nextPage",
    account: "accountId",
  },
  pagination: "page",
  absence: "complete_only",
};

export const ATLAS_EXAMPLE = {
  service: ATLAS_EXAMPLE_SERVICE,
  routes: ATLAS_EXAMPLE_ROUTES,
  draft: ATLAS_EXAMPLE_DRAFT,
} as const;

/**
 * Deterministic two-page simulated reader for the `atlas` connector example (no AI, no network).
 */
export function createAtlasExampleReader(): ConnectorReader {
  return {
    async read(route: Route, page: number): Promise<ConnectorReadResult> {
      if (route.routeId === "atlas:get:/accounts") {
        if (page === 1) {
          return { status: 200, truncated: false, body: { accounts: [{ id: "acct-1" }, { id: "acct-2" }], nextPage: 2 } };
        }
        if (page === 2) {
          return { status: 200, truncated: false, body: { accounts: [{ id: "acct-3" }], nextPage: null } };
        }
        return { status: 404, truncated: false, body: { error: "page_out_of_range" } };
      }
      if (route.routeId === "atlas:get:/grants") {
        if (page === 1) {
          return {
            status: 200,
            truncated: false,
            body: { grants: [{ id: "grant-1", accountId: "acct-1" }], nextPage: 2 },
          };
        }
        if (page === 2) {
          return {
            status: 200,
            truncated: false,
            body: { grants: [{ id: "grant-2", accountId: "acct-2" }], nextPage: null },
          };
        }
        return { status: 404, truncated: false, body: { error: "page_out_of_range" } };
      }
      return { status: 404, truncated: false, body: { error: "unexpected_route" } };
    },
  };
}
