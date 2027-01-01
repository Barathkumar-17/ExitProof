import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { normalizePathShape } from "./allowlist";
import { parseRetryAfterMs, redactSecrets, RouterError } from "./errors";
import type { AllowedRoute, ExecuteInput, ResolvedRoute, RouterHeaders, RouterResponse, RouterTransport } from "./types";

export const DEFAULT_PRODUCK_MCP_URL = "https://agentic.tryproduck.com/mcp";

const mcpTextBlockSchema = z.object({ type: z.literal("text"), text: z.string() });
const mcpToolCallResultSchema = z.object({
  isError: z.boolean().optional(),
  structuredContent: z.unknown().optional(),
  content: z.array(mcpTextBlockSchema).optional(),
});
const mcpEnvelopeSchema = z.object({
  result: z.unknown(),
  error: z.string().nullable().optional(),
  logs: z.array(z.unknown()).optional(),
  latency_ms: z.number().optional(),
});
const routeCandidateSchema = z.object({
  routeId: z.string().min(1).optional(),
  route_id: z.string().min(1).optional(),
  id: z.string().min(1).optional(),
  method: z.string().min(1).optional(),
  path: z.string().min(1).optional(),
  auth_policy: z.string().optional(),
  auth_status: z.string().optional(),
});
const searchResultSchema = z.object({
  mode: z.string().optional(),
  provider: z.string().optional(),
  candidates: z.array(routeCandidateSchema).optional(),
});
const callResultSchema = z.object({
  route_id: z.string().optional(),
  status: z.number().int(),
  headers: z.record(z.string(), z.unknown()).optional(),
  body: z.unknown().optional(),
  body_truncated: z.boolean().optional(),
  validation_warnings: z.array(z.unknown()).optional(),
  latency_ms: z.number().optional(),
});

export type McpToolCaller = Readonly<{
  callTool(name: "search" | "execute", args: Readonly<{ code: string }>): Promise<unknown>;
  close(): Promise<void>;
}>;

export type ProduckMcpOptions = Readonly<{
  apiKey: string;
  url?: string;
  caller?: McpToolCaller;
  createCaller?: () => Promise<McpToolCaller>;
  now?: () => number;
}>;

export function extractEnvelope(raw: unknown, secrets: readonly string[]): z.infer<typeof mcpEnvelopeSchema> {
  const toolResult = mcpToolCallResultSchema.parse(raw);
  let candidate: unknown = toolResult.structuredContent;
  if (candidate === undefined) {
    const text = toolResult.content?.[0]?.text;
    if (text) {
      try {
        candidate = JSON.parse(text);
      } catch {
        throw new RouterError("transport_error", `Unreadable MCP response: ${text.slice(0, 200)}`, { secrets });
      }
    }
  }
  const parsed = mcpEnvelopeSchema.safeParse(candidate);
  if (!parsed.success) {
    if (toolResult.isError) {
      throw new RouterError("transport_error", "Produck MCP tool reported an error.", { secrets });
    }
    throw new RouterError("transport_error", "Unexpected Produck MCP response envelope.", { secrets });
  }
  if (toolResult.isError || parsed.data.error) {
    // Preserve non-2xx HTTP call envelopes returned inside an isError wrapper (e.g. 404/502)
    // so callers handle the real HTTP status instead of misclassifying "Not Found" as invalid_route.
    if (!parsed.data.error) {
      const httpResult = callResultSchema.safeParse(parsed.data.result);
      if (httpResult.success && (httpResult.data.status < 200 || httpResult.data.status >= 300)) {
        return parsed.data;
      }
    }
    const fallbackDetail =
      typeof parsed.data.result === "string"
        ? parsed.data.result
        : parsed.data.result && typeof parsed.data.result === "object"
          ? JSON.stringify(parsed.data.result)
          : "";
    const message = parsed.data.error || redactSecrets(fallbackDetail, secrets).slice(0, 200) || "Produck tool error";
    if (/route.*(not found|invalid|unknown)|unknown route/i.test(message)) {
      throw new RouterError("invalid_route", message, { secrets });
    }
    if (/unauthenticated|access denied|not authenticated|401/i.test(message)) {
      throw new RouterError("transport_error", message, { status: 401, secrets });
    }
    throw new RouterError("transport_error", message, { secrets });
  }
  return parsed.data;
}

function normalizeHeaders(raw: Record<string, unknown> | undefined): RouterHeaders | undefined {
  if (!raw) return undefined;
  const headers: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") headers[key.toLowerCase()] = value;
  }
  return headers;
}

export function buildSearchCode(spec: AllowedRoute): string {
  const queryJson = JSON.stringify(spec.searchQuery);
  const providerJson = JSON.stringify(spec.provider);
  const canonicalIdJson = JSON.stringify(`${spec.provider}:${spec.method.toLowerCase()}:${spec.pathTemplate}`);
  return `async () => { const r = await produck.search(${queryJson}, { provider: ${providerJson} }); const hit = (r?.candidates || []).find(c => String(c.method || "").toUpperCase() === ${JSON.stringify(spec.method)} && c.path === ${JSON.stringify(spec.pathTemplate)}); if (hit) return r; const direct = await produck.getRoute(${canonicalIdJson}).catch(() => null); if (direct && direct.routeId) return { mode: "routes", provider: ${providerJson}, candidates: [{ routeId: direct.routeId, method: direct.method, path: direct.path, auth_policy: direct.auth_policy, auth_status: direct.auth_status }] }; return r; }`;
}

export function buildExecuteCode(input: ExecuteInput): string {
  const payload: Record<string, unknown> = {
    route_id: input.routeId,
    ...(Object.keys(input.pathParams).length > 0 ? { path_params: input.pathParams } : {}),
    ...(input.query ? { query: input.query } : {}),
    ...(input.body !== undefined ? { body: input.body } : {}),
  };
  return `async () => { return await produck.call(${JSON.stringify(payload)}); }`;
}

export async function createSdkCaller(apiKey: string, url: string): Promise<McpToolCaller> {
  const client = new Client({ name: "exitproof", version: "0.1.0" });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: `Bearer ${apiKey}` } },
  });
  await client.connect(transport);
  return {
    async callTool(name, args) {
      return client.callTool({ name, arguments: { code: args.code } });
    },
    async close() {
      await client.close();
    },
  };
}

function summarizeErrorMessage(rawMessage: string, status: number | undefined, secrets: readonly string[]): string {
  if (/<!doctype html|<html[\s>]/i.test(rawMessage)) {
    return `Produck upstream unavailable (${status ?? "html_error"}).`;
  }
  return redactSecrets(rawMessage, secrets).slice(0, 300);
}

function classifyTransportError(error: unknown, secrets: readonly string[]): RouterError {
  if (error instanceof RouterError) return error;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const codeValue = error && typeof error === "object" && "code" in error ? (error as { code?: unknown }).code : undefined;
  const status = typeof codeValue === "number" && codeValue >= 100 && codeValue <= 599 ? codeValue : undefined;
  const message = summarizeErrorMessage(rawMessage, status, secrets);
  if (/unauthenticated|access denied|not authenticated/i.test(message) || status === 401) {
    return new RouterError("transport_error", "Produck authentication failed (401).", { status: 401, secrets });
  }
  if (/route.*(not found|invalid|unknown)/i.test(message)) {
    return new RouterError("invalid_route", message, { status, secrets });
  }
  return new RouterError("transport_error", message, { status, retryable: status === 429 || (status !== undefined && status >= 500), secrets });
}

export function createProduckMcpTransport(options: ProduckMcpOptions): RouterTransport & { close(): Promise<void> } {
  const secrets = options.apiKey ? [options.apiKey] : [];
  const url = options.url ?? DEFAULT_PRODUCK_MCP_URL;
  const now = options.now ?? Date.now;
  let callerPromise: Promise<McpToolCaller> | null = options.caller ? Promise.resolve(options.caller) : null;

  async function getCaller(): Promise<McpToolCaller> {
    if (!options.caller && !options.createCaller && !options.apiKey) {
      throw new RouterError("transport_error", "PRODUCK_API_KEY is not set.", { status: 401 });
    }
    if (!callerPromise) {
      callerPromise = options.createCaller
        ? options.createCaller()
        : options.caller
          ? Promise.resolve(options.caller)
          : createSdkCaller(options.apiKey, url);
    }
    try {
      return await callerPromise;
    } catch (error) {
      callerPromise = null;
      throw classifyTransportError(error, secrets);
    }
  }

  async function resetCaller(): Promise<void> {
    if (!callerPromise) return;
    const stale = await callerPromise.catch(() => null);
    callerPromise = null;
    if (stale) {
      await stale.close().catch(() => {});
    }
  }

  function isSessionBreakError(error: unknown, mapped: RouterError): boolean {
    if (mapped.status === 401 || (mapped.status !== undefined && mapped.status >= 500)) return true;
    const text = error instanceof Error ? error.message : String(error);
    return /fetch failed|econnreset|etimedout|socket hang up|session.*(expired|not found|closed)/i.test(text);
  }

  return {
    async search(spec: AllowedRoute, signal: AbortSignal): Promise<ResolvedRoute | null> {
      if (signal.aborted) {
        throw new RouterError("timeout", "Router search was aborted.", { retryable: true, secrets });
      }
      const onAbort = () => { void resetCaller(); };
      signal.addEventListener("abort", onAbort, { once: true });
      let raw: unknown;
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const caller = await getCaller();
          try {
            raw = await caller.callTool("search", { code: buildSearchCode(spec) });
            break;
          } catch (error) {
            const mapped = classifyTransportError(error, secrets);
            if (isSessionBreakError(error, mapped)) {
              await resetCaller();
              if (attempt === 0 && !signal.aborted && mapped.status !== 401) continue;
            }
            throw mapped;
          }
        }
      } finally {
        signal.removeEventListener("abort", onAbort);
      }
      const envelope = extractEnvelope(raw, secrets);
      const result = searchResultSchema.parse(envelope.result);
      const candidates = result.candidates ?? [];
      const hit = candidates.find((item) => {
        const method = item.method?.toUpperCase();
        const path = item.path ? normalizePathShape(item.path) : "";
        return method === spec.method && path === spec.pathShape;
      });
      if (!hit) return null;
      const id = hit.routeId ?? hit.route_id ?? hit.id;
      if (!id || !hit.path) return null;
      return {
        id,
        provider: spec.provider,
        method: spec.method,
        path: hit.path,
        ...(hit.auth_status ? { authStatus: hit.auth_status } : {}),
      };
    },

    async execute(input: ExecuteInput): Promise<RouterResponse> {
      if (input.signal.aborted) {
        throw new RouterError("timeout", "Router call was aborted.", { retryable: true, secrets });
      }
      const onAbort = () => { void resetCaller(); };
      input.signal.addEventListener("abort", onAbort, { once: true });
      let raw: unknown;
      try {
        const maxAttempts = input.spec.write ? 1 : 2;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const caller = await getCaller();
          try {
            raw = await caller.callTool("execute", { code: buildExecuteCode(input) });
            break;
          } catch (error) {
            const mapped = classifyTransportError(error, secrets);
            if (isSessionBreakError(error, mapped)) {
              await resetCaller();
              // Retry once on transient network/5xx errors for read-only routes only. Never retry writes.
              if (attempt + 1 < maxAttempts && !input.signal.aborted && mapped.status !== 401) continue;
            }
            if (mapped.status === 401) {
              return { status: 401, data: { error: "unauthenticated_access" } };
            }
            if (mapped.status === 403 || mapped.status === 429 || (mapped.status !== undefined && mapped.status >= 500)) {
              return { status: mapped.status, data: { error: mapped.message } };
            }
            throw mapped;
          }
        }
      } finally {
        input.signal.removeEventListener("abort", onAbort);
      }
      let envelope: z.infer<typeof mcpEnvelopeSchema>;
      try {
        envelope = extractEnvelope(raw, secrets);
      } catch (error) {
        if (error instanceof RouterError && error.status === 401) {
          return { status: 401, data: { error: "unauthenticated_access" } };
        }
        throw error;
      }
      const callResult = callResultSchema.safeParse(envelope.result);
      if (!callResult.success) {
        throw new RouterError("transport_error", "Unexpected Produck execute result shape.", { secrets });
      }
      const headers = normalizeHeaders(callResult.data.headers);
      const afterMs = parseRetryAfterMs(headers, now());
      return {
        status: callResult.data.status,
        data: callResult.data.body ?? null,
        ...(headers ? { headers } : {}),
        ...(afterMs !== undefined ? { afterMs } : {}),
        ...(callResult.data.body_truncated ? { truncated: true } : {}),
      };
    },

    async close(): Promise<void> {
      await resetCaller();
    },
  };
}
