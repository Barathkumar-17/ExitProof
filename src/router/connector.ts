import { z } from "zod";
import { routeSchema, serviceSchema, type Route } from "../core/connector";
import { redactSecrets, RouterError } from "./errors";
import { literal } from "./literal";
import { createSdkCaller, DEFAULT_PRODUCK_MCP_URL, extractEnvelope, type McpToolCaller } from "./produck-mcp";

export const CONNECTOR_MAX_PAGES = 50;
const DEFAULT_CONNECTOR_TIMEOUT_MS = 15_000;
const MAX_SEARCH_CANDIDATES = 25;
const SAFE_FIELD = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const STATIC_PATH = /^(?:\/[A-Za-z0-9_-]+)+$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const callResultSchema = z.object({
  route_id: z.string().optional(),
  status: z.number().int(),
  headers: z.record(z.string(), z.unknown()).optional(),
  body: z.unknown().optional(),
  body_truncated: z.boolean().optional(),
  validation_warnings: z.array(z.unknown()).optional(),
  latency_ms: z.number().optional(),
});

const searchRoutesEnvelopeSchema = z.object({
  routes: z.array(z.unknown()).max(MAX_SEARCH_CANDIDATES),
});

export type ConnectorReadResult = Readonly<{
  status: number;
  truncated: boolean;
  body: unknown;
}>;

export type ConnectorRouter = Readonly<{
  search(service: string): Promise<Route[]>;
  read(route: Route, page: number): Promise<ConnectorReadResult>;
  close(): Promise<void>;
}>;

export type ConnectorRouterOptions = Readonly<{
  apiKey?: string;
  url?: string;
  caller?: McpToolCaller;
  createCaller?: () => Promise<McpToolCaller>;
  timeoutMs?: number;
  maxPages?: number;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSafeFieldName(name: string): boolean {
  return (
    SAFE_FIELD.test(name) &&
    !Object.hasOwn(Object.prototype, name) &&
    !/^(prototype|error|errors)$/i.test(name)
  );
}

function extractPermission(raw: Record<string, unknown>): string | null {
  if (typeof raw.permission === "string") {
    const trimmed = raw.permission.trim();
    if (trimmed.length >= 1 && trimmed.length <= 120 && !CONTROL_CHARS.test(trimmed)) {
      return trimmed;
    }
    return null;
  }
  if (Array.isArray(raw.scopes) && raw.scopes.length > 0 && raw.scopes.every((s) => typeof s === "string" && s.trim().length > 0)) {
    const joined = raw.scopes.map((s) => s.trim()).join(" ");
    if (joined.length >= 1 && joined.length <= 120 && !CONTROL_CHARS.test(joined)) {
      return joined;
    }
    return null;
  }
  if (typeof raw.auth_policy === "string") {
    const trimmed = raw.auth_policy.trim();
    if (trimmed.length >= 1 && trimmed.length <= 120 && !CONTROL_CHARS.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

function isNullableIntegerSchema(prop: unknown): boolean {
  if (!isRecord(prop)) return false;
  if (prop.type === "integer" && prop.nullable === true) return true;
  if (Array.isArray(prop.type) && prop.type.includes("integer") && prop.type.includes("null")) return true;
  for (const key of ["anyOf", "oneOf"] as const) {
    const variants = prop[key];
    if (Array.isArray(variants)) {
      const hasInt = variants.some((v) => isRecord(v) && v.type === "integer");
      const hasNull = variants.some((v) => isRecord(v) && v.type === "null");
      if (hasInt && hasNull) return true;
    }
  }
  return false;
}

function getResponseSchema(schema: Record<string, unknown>): Record<string, unknown> | null {
  const responses = schema.responses;
  if (isRecord(responses)) {
    const ok = responses["200"];
    if (isRecord(ok)) {
      const content = ok.content;
      if (isRecord(content)) {
        const json = content["application/json"];
        if (isRecord(json) && isRecord(json.schema)) return json.schema;
      }
      if (isRecord(ok.schema)) return ok.schema;
    }
  }
  if (isRecord(schema.responseSchema)) return schema.responseSchema;
  return null;
}

function hasSupportedPageParam(schema: Record<string, unknown>): boolean {
  const params = schema.parameters;
  if (!Array.isArray(params)) return false;
  let foundPage = false;
  for (const param of params) {
    if (!isRecord(param)) return false;
    const name = typeof param.name === "string" ? param.name : "";
    const location = typeof param.in === "string" ? param.in : "";
    if (name === "page" && location === "query") {
      const type = isRecord(param.schema) ? param.schema.type : param.type;
      if (type !== "integer") return false;
      foundPage = true;
      continue;
    }
    if (param.required === true) {
      // read(route, page) supplies only query.page and never invents required parameters.
      return false;
    }
  }
  return foundPage;
}

function extractSchemaFields(schema: Record<string, unknown>): string[] | null {
  if (!hasSupportedPageParam(schema)) return null;
  const responseSchema = getResponseSchema(schema);
  if (!responseSchema || !isRecord(responseSchema.properties)) return null;
  if (responseSchema.type !== undefined && responseSchema.type !== "object") return null;

  const props = responseSchema.properties;
  const fieldSet = new Set<string>();
  let hasListWithRowFields = false;
  let hasNullableIntNext = false;

  for (const [key, prop] of Object.entries(props)) {
    if (!isSafeFieldName(key) || !isRecord(prop)) continue;
    fieldSet.add(key);
    if (isNullableIntegerSchema(prop)) {
      hasNullableIntNext = true;
    }
    if (prop.type === "array" && isRecord(prop.items) && isRecord(prop.items.properties)) {
      let rowFields = 0;
      for (const rowKey of Object.keys(prop.items.properties)) {
        if (!isSafeFieldName(rowKey)) continue;
        fieldSet.add(rowKey);
        rowFields++;
      }
      if (rowFields > 0) hasListWithRowFields = true;
    }
  }

  if (!hasListWithRowFields || !hasNullableIntNext || fieldSet.size === 0 || fieldSet.size > 128) {
    return null;
  }
  return Array.from(fieldSet).sort();
}

/**
 * Validates and binds a raw Produck `getRoute` record to an exact, static,
 * service-scoped, read-only GET route with `page` pagination and a complete schema.
 */
export function parseConnectorRouteMeta(raw: unknown, expectedService: string): Route | null {
  if (!isRecord(raw)) return null;
  if (raw.deprecated === true) return null;

  const serviceCheck = serviceSchema.safeParse(expectedService);
  if (!serviceCheck.success) return null;

  const rawService =
    typeof raw.providerId === "string"
      ? raw.providerId
      : typeof raw.provider === "string"
        ? raw.provider
        : typeof raw.service === "string"
          ? raw.service
          : "";
  if (rawService !== expectedService) return null;

  const method = typeof raw.method === "string" ? raw.method.toUpperCase() : "";
  if (method !== "GET") return null;

  const path = typeof raw.path === "string" ? raw.path : "";
  if (!STATIC_PATH.test(path)) return null;

  const routeId =
    typeof raw.routeId === "string"
      ? raw.routeId
      : typeof raw.route_id === "string"
        ? raw.route_id
        : typeof raw.id === "string"
          ? raw.id
          : "";
  const expectedRouteId = `${expectedService}:get:${path}`;
  if (routeId !== expectedRouteId) return null;

  const permission = extractPermission(raw);
  if (!permission) return null;

  if (!isRecord(raw.schema)) return null;
  const fields = extractSchemaFields(raw.schema);
  if (!fields) return null;

  const parsed = routeSchema.safeParse({
    service: expectedService,
    routeId,
    method: "GET",
    path,
    fields,
    permission,
  });
  return parsed.success ? parsed.data : null;
}

export function buildConnectorSearchCode(service: string): string {
  const safeService = serviceSchema.parse(service);
  const serviceJson = literal(safeService);
  return `async () => { const found = await produck.search("list accounts access users members", { provider: ${serviceJson}, limit: ${MAX_SEARCH_CANDIDATES} }); const candidates = Array.isArray(found?.candidates) ? found.candidates.slice(0, ${MAX_SEARCH_CANDIDATES}) : []; const routes = []; for (const c of candidates) { const id = c?.routeId ?? c?.route_id ?? c?.id; const method = String(c?.method || "").toUpperCase(); const path = String(c?.path || ""); if (!id || method !== "GET" || !/^(?:\\/[A-Za-z0-9_-]+)+$/.test(path)) continue; const detail = await produck.getRoute(id).catch(() => null); if (detail) routes.push(detail); } return { routes }; }`;
}

export function buildConnectorGetRouteCode(routeId: string): string {
  return `async () => { return await produck.getRoute(${literal(routeId)}); }`;
}

export function buildConnectorReadCode(routeId: string, page: number): string {
  const payload = { route_id: routeId, query: { page } };
  return `async () => { return await produck.call(${literal(payload)}); }`;
}

async function withTimeout<T>(timeoutMs: number, run: (signal: AbortSignal) => Promise<T>, secrets: readonly string[]): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new RouterError("timeout", `Connector router timed out after ${timeoutMs}ms.`, { retryable: true, secrets }));
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), timeoutPromise]);
  } catch (error) {
    if (error instanceof RouterError) throw error;
    if (controller.signal.aborted) {
      throw new RouterError("timeout", `Connector router timed out after ${timeoutMs}ms.`, { retryable: true, secrets });
    }
    const raw = error instanceof Error ? error.message : String(error);
    throw new RouterError("transport_error", redactSecrets(raw, secrets).slice(0, 300), { secrets });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function connectorRouter(options: ConnectorRouterOptions = {}): ConnectorRouter {
  const apiKey = options.apiKey?.trim() ?? "";
  const secrets = apiKey ? [apiKey] : [];
  const url = options.url ?? DEFAULT_PRODUCK_MCP_URL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CONNECTOR_TIMEOUT_MS;
  const maxPages = options.maxPages ?? CONNECTOR_MAX_PAGES;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RouterError("invalid_params", "Connector router timeoutMs must be a positive finite number.");
  }
  z.int().min(1).max(CONNECTOR_MAX_PAGES).parse(maxPages);

  let callerPromise: Promise<McpToolCaller> | null = options.caller ? Promise.resolve(options.caller) : null;

  async function getCaller(): Promise<McpToolCaller> {
    if (!options.caller && !options.createCaller && !apiKey) {
      throw new RouterError("transport_error", "PRODUCK_API_KEY is not set.", { status: 401 });
    }
    if (!callerPromise) {
      callerPromise = options.createCaller
        ? options.createCaller()
        : options.caller
          ? Promise.resolve(options.caller)
          : createSdkCaller(apiKey, url);
    }
    try {
      return await callerPromise;
    } catch (error) {
      callerPromise = null;
      const raw = error instanceof Error ? error.message : String(error);
      throw new RouterError("transport_error", redactSecrets(raw, secrets).slice(0, 300), { secrets });
    }
  }

  return {
    async search(service: string): Promise<Route[]> {
      const validService = serviceSchema.parse(service);
      const raw = await withTimeout(
        timeoutMs,
        async () => {
          const caller = await getCaller();
          return caller.callTool("search", { code: buildConnectorSearchCode(validService) });
        },
        secrets,
      );
      const envelope = extractEnvelope(raw, secrets);
      const parsed = searchRoutesEnvelopeSchema.safeParse(envelope.result);
      if (!parsed.success) {
        throw new RouterError("transport_error", "Unexpected connector search response shape.", { secrets });
      }
      const byId = new Map<string, Route>();
      for (const candidate of parsed.data.routes) {
        const route = parseConnectorRouteMeta(candidate, validService);
        if (route && !byId.has(route.routeId)) {
          byId.set(route.routeId, route);
        }
      }
      return Array.from(byId.values()).sort((a, b) => a.routeId.localeCompare(b.routeId));
    },

    async read(route: Route, page: number): Promise<ConnectorReadResult> {
      const parsedRoute = routeSchema.safeParse(route);
      if (!parsedRoute.success) {
        throw new RouterError("invalid_route", "Connector route failed schema validation.", { secrets });
      }
      const validRoute = parsedRoute.data;
      const parsedPage = z.int().min(1).max(maxPages).safeParse(page);
      if (!parsedPage.success) {
        throw new RouterError("invalid_params", `Connector page must be an integer between 1 and ${maxPages}.`, { secrets });
      }
      const validPage = parsedPage.data;

      // Re-verify exact route, schema, pagination, and permission binding before calling execute.
      const metaRaw = await withTimeout(
        timeoutMs,
        async () => {
          const caller = await getCaller();
          return caller.callTool("search", { code: buildConnectorGetRouteCode(validRoute.routeId) });
        },
        secrets,
      );
      const metaEnvelope = extractEnvelope(metaRaw, secrets);
      const verified = parseConnectorRouteMeta(metaEnvelope.result, validRoute.service);
      if (!verified) {
        throw new RouterError("invalid_route", `Connector route ${validRoute.routeId} failed schema or pagination checks.`, { secrets });
      }
      if (
        verified.routeId !== validRoute.routeId ||
        verified.path !== validRoute.path ||
        verified.permission !== validRoute.permission ||
        validRoute.fields.some((f) => !verified.fields.includes(f))
      ) {
        throw new RouterError("invalid_route", `Connector route ${validRoute.routeId} no longer matches its approved binding.`, { secrets });
      }

      const execRaw = await withTimeout(
        timeoutMs,
        async () => {
          const caller = await getCaller();
          return caller.callTool("execute", { code: buildConnectorReadCode(validRoute.routeId, validPage) });
        },
        secrets,
      );
      const execEnvelope = extractEnvelope(execRaw, secrets);
      const callResult = callResultSchema.safeParse(execEnvelope.result);
      if (!callResult.success) {
        throw new RouterError("transport_error", "Unexpected connector execute response shape.", { secrets });
      }
      return {
        status: callResult.data.status,
        truncated: Boolean(callResult.data.body_truncated),
        body: callResult.data.body ?? null,
      };
    },

    async close(): Promise<void> {
      if (!callerPromise) return;
      const stale = await callerPromise.catch(() => null);
      callerPromise = null;
      if (stale) {
        await stale.close().catch(() => {});
      }
    },
  };
}
