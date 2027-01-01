import { extractPathParamNames, getAllowedRoute, matchesAllowedRoute } from "./allowlist";
import { parseRetryAfterMs, RouterError, validatePathParam, validateQueryParam } from "./errors";
import type { AllowedRoute, ResolvedRoute, RouterClient, RouterRequest, RouterResponse, RouterTransport } from "./types";

export const DEFAULT_ROUTER_TIMEOUT_MS = 15_000;

export type RouterClientOptions = Readonly<{
  timeoutMs?: number;
  secrets?: readonly string[];
  now?: () => number;
}>;

function cleanQuery(
  query: RouterRequest["query"],
): Readonly<Record<string, string | number | boolean>> | undefined {
  if (!query) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) {
      validateQueryParam(key, value);
      out[key] = value;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function buildPathParams(
  spec: AllowedRoute,
  route: ResolvedRoute,
  provided: RouterRequest["pathParams"],
): Readonly<Record<string, string>> {
  const expectedNames = extractPathParamNames(spec.pathTemplate);
  const targetNames = extractPathParamNames(route.path);
  const input = provided ?? {};

  const orderedValues: string[] = [];
  for (const name of expectedNames) {
    const value = input[name];
    if (typeof value !== "string") {
      throw new RouterError("invalid_params", `Missing path parameter "${name}" for route ${spec.name}.`);
    }
    validatePathParam(name, value);
    orderedValues.push(value);
  }

  for (const key of Object.keys(input)) {
    if (!expectedNames.includes(key)) {
      throw new RouterError("invalid_params", `Unexpected path parameter "${key}" for route ${spec.name}.`);
    }
  }

  if (targetNames.length !== orderedValues.length) {
    throw new RouterError("invalid_route", `Resolved route ${spec.name} path parameter count does not match allowlist.`);
  }

  const mapped: Record<string, string> = {};
  for (let i = 0; i < targetNames.length; i++) {
    const targetName = targetNames[i];
    const value = orderedValues[i];
    if (targetName !== undefined && value !== undefined) {
      mapped[targetName] = value;
    }
  }
  return mapped;
}

async function withTimeout<T>(
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<T>,
  secrets: readonly string[],
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new RouterError("timeout", `Router call timed out after ${timeoutMs}ms.`, { retryable: true, secrets }));
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), timeoutPromise]);
  } catch (error) {
    if (error instanceof RouterError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    if (controller.signal.aborted) {
      throw new RouterError("timeout", `Router call timed out after ${timeoutMs}ms.`, { retryable: true, secrets });
    }
    throw new RouterError("transport_error", message, { secrets });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function createRouterClient(
  transport: RouterTransport,
  options: RouterClientOptions = {},
): RouterClient {
  const timeoutMs = options.timeoutMs ?? DEFAULT_ROUTER_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RouterError("invalid_params", "Router timeoutMs must be a positive finite number.");
  }
  const secrets = options.secrets ?? [];
  const now = options.now ?? Date.now;
  const routeCache = new Map<string, ResolvedRoute>();

  async function resolveRoute(spec: AllowedRoute, forceRefresh: boolean): Promise<ResolvedRoute> {
    if (!forceRefresh) {
      const cached = routeCache.get(spec.name);
      if (cached) return cached;
    }
    const found = await withTimeout(timeoutMs, (signal) => transport.search(spec, signal), secrets);
    if (!found || !found.id.trim()) {
      throw new RouterError("route_not_found", `Route ${spec.name} was not found in Produck.`, { secrets });
    }
    if (!matchesAllowedRoute(spec, found.provider, found.method, found.path)) {
      throw new RouterError(
        "invalid_route",
        `Produck returned an unexpected route for ${spec.name}.`,
        { secrets },
      );
    }
    const normalized: ResolvedRoute = { ...found, id: found.id.trim() };
    routeCache.set(spec.name, normalized);
    return normalized;
  }

  async function executeOnce<T>(spec: AllowedRoute, route: ResolvedRoute, request: RouterRequest): Promise<RouterResponse<T>> {
    const pathParams = buildPathParams(spec, route, request.pathParams);
    const query = cleanQuery(request.query);
    const raw = await withTimeout(
      timeoutMs,
      (signal) =>
        transport.execute({
          routeId: route.id,
          spec,
          pathParams,
          ...(query ? { query } : {}),
          ...(request.body !== undefined ? { body: request.body } : {}),
          signal,
        }),
      secrets,
    );
    const afterMs = raw.afterMs ?? parseRetryAfterMs(raw.headers, now());
    return {
      status: raw.status,
      data: raw.data as T,
      ...(raw.headers ? { headers: raw.headers } : {}),
      ...(afterMs !== undefined ? { afterMs } : {}),
      ...(raw.timedOut ? { timedOut: true } : {}),
      ...(raw.truncated ? { truncated: true } : {}),
    };
  }

  return {
    async call<T = unknown>(request: RouterRequest): Promise<RouterResponse<T>> {
      const spec = getAllowedRoute(request.route);
      if (!spec) {
        throw new RouterError("route_not_allowed", `Route "${String(request.route)}" is not in the allowlist.`, { secrets });
      }
      const hadCached = routeCache.has(spec.name);
      const route = await resolveRoute(spec, false);
      try {
        return await executeOnce<T>(spec, route, request);
      } catch (error) {
        // Refresh a cached route ID exactly once if the router reports it is no longer valid.
        // Do not retry writes on timeout, 5xx, or transport failures.
        if (error instanceof RouterError && error.code === "invalid_route" && hadCached && !spec.write) {
          routeCache.delete(spec.name);
          const refreshed = await resolveRoute(spec, true);
          return executeOnce<T>(spec, refreshed, request);
        }
        throw error;
      }
    },
  };
}
