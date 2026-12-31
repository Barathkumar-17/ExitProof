import { ProviderReadError, type Observation, type Provider, type WriteOutcome } from "../core/contracts";
import type { RouterHeaders, RouterResponse } from "./types";

export type RouterErrorCode =
  | "route_not_allowed"
  | "route_not_found"
  | "invalid_route"
  | "invalid_params"
  | "timeout"
  | "transport_error";

const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const TOKEN_PATTERNS: readonly RegExp[] = [
  /Bearer\s+[A-Za-z0-9._\-+/=]+/gi,
  /Authorization\s*[:=]\s*[^\s,;'"}\]]+/gi,
  /([?&](?:access_token|api_key|token|secret|client_secret)=)[^&#\s'"]+/gi,
  /("(?:authorization|api_key|access_token|client_secret|produck_api_key|clerk_secret_key)"\s*:\s*")[^"]+"/gi,
  /\b(?:ghp|gho|ghu|ghs|ghr|github_pat|sk|pk)_[A-Za-z0-9_]{8,}\b/g,
  /\b[12]\/[0-9]+:[A-Za-z0-9]{16,}(?::[A-Za-z0-9]{16,})?\b/g,
];

export function redactSecrets(input: string, secrets: readonly string[] = []): string {
  let out = input;
  for (const secret of secrets) {
    // Only substitute non-trivial secret values so short test strings never corrupt words.
    if (secret.trim().length >= 6) {
      out = out.replaceAll(secret, "<redacted>");
    }
  }
  for (const pattern of TOKEN_PATTERNS) {
    out = out.replace(pattern, (match, group1?: string) => {
      const lower = match.toLowerCase();
      if (lower.startsWith("bearer")) return "Bearer <redacted>";
      if (lower.startsWith("authorization")) return "Authorization: <redacted>";
      if (typeof group1 === "string" && group1.startsWith("\"")) return `${group1}<redacted>"`;
      if (typeof group1 === "string" && (group1.startsWith("?") || group1.startsWith("&"))) return `${group1}<redacted>`;
      return "<redacted>";
    });
  }
  return out;
}

export class RouterError extends Error {
  readonly code: RouterErrorCode;
  readonly status?: number;
  readonly afterMs?: number;
  readonly retryable: boolean;

  constructor(
    code: RouterErrorCode,
    message: string,
    options: { status?: number; afterMs?: number; retryable?: boolean; secrets?: readonly string[] } = {},
  ) {
    super(redactSecrets(message, options.secrets));
    this.name = "RouterError";
    this.code = code;
    this.status = options.status;
    this.afterMs = options.afterMs;
    this.retryable = options.retryable ?? false;
  }
}

export function validatePathParam(name: string, value: string): void {
  if (value.length === 0) {
    throw new RouterError("invalid_params", `Missing path parameter "${name}".`);
  }
  if (value === "." || value === ".." || value.includes("/") || value.includes("\\") || CONTROL_CHAR_PATTERN.test(value)) {
    throw new RouterError("invalid_params", `Invalid path parameter "${name}".`);
  }
}

export function validateQueryParam(name: string, value: string | number | boolean): void {
  if (typeof value === "string" && CONTROL_CHAR_PATTERN.test(value)) {
    throw new RouterError("invalid_params", `Invalid query parameter "${name}".`);
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new RouterError("invalid_params", `Invalid numeric query parameter "${name}".`);
  }
}

function getHeader(headers: RouterHeaders | undefined, target: string): string | undefined {
  if (!headers) return undefined;
  const lower = target.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower && typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

export function parseRetryAfterMs(headers: RouterHeaders | undefined, nowMs: number = Date.now()): number | undefined {
  const raw = getHeader(headers, "retry-after")?.trim();
  if (raw) {
    if (/^\d+(?:\.\d+)?$/.test(raw)) {
      const seconds = Number(raw);
      return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds * 1000) : undefined;
    }
    const timestamp = Date.parse(raw);
    if (!Number.isNaN(timestamp)) return Math.max(0, timestamp - nowMs);
  }
  const reset = getHeader(headers, "x-ratelimit-reset")?.trim();
  if (reset && /^\d+$/.test(reset)) {
    const remaining = getHeader(headers, "x-ratelimit-remaining")?.trim();
    if (remaining === "0") {
      const resetMs = Number(reset) * 1000;
      if (Number.isFinite(resetMs)) return Math.max(0, resetMs - nowMs);
    }
  }
  return undefined;
}

function extractMessageText(data: unknown): string {
  if (typeof data === "string") return data;
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    const msg = record.message ?? record.error;
    if (typeof msg === "string") return msg;
  }
  return "";
}

export function isRateLimitResponse(status: number, headers?: RouterHeaders, data?: unknown): boolean {
  if (status === 429) return true;
  if (status !== 403) return false;
  const remaining = getHeader(headers, "x-ratelimit-remaining");
  if (remaining !== undefined && remaining.trim() === "0") return true;
  if (getHeader(headers, "retry-after") !== undefined) return true;
  return /rate\s*limit/i.test(extractMessageText(data));
}

function resolveAfterMs(response: RouterResponse, nowMs?: number): number | undefined {
  return response.afterMs ?? parseRetryAfterMs(response.headers, nowMs);
}

/**
 * Maps an unsuccessful read response to a contract `Observation`.
 * Callers must pass `absentObservation` only after verifying the parent is readable.
 */
export function mapReadOutcome(
  response: RouterResponse,
  options: { absentObservation?: Observation; nowMs?: number; secrets?: readonly string[] } = {},
): Observation {
  const { status, headers, data, timedOut } = response;
  if (timedOut || status === 0 || status >= 500) {
    return { kind: "inconclusive", reason: timedOut ? "timeout" : `service_error_${status}` };
  }
  if (isRateLimitResponse(status, headers, data)) {
    const afterMs = resolveAfterMs(response, options.nowMs);
    return afterMs === undefined
      ? { kind: "inconclusive", reason: "rate_limited" }
      : { kind: "inconclusive", reason: "rate_limited", afterMs };
  }
  if (status === 401) {
    return { kind: "needs_person", reason: "reconnect" };
  }
  if (status === 403) {
    return { kind: "needs_person", reason: "permission" };
  }
  if (status === 404) {
    return options.absentObservation ?? { kind: "inconclusive", reason: "not_found_parent_unverified" };
  }
  return { kind: "inconclusive", reason: redactSecrets(`http_${status}`, options.secrets) };
}

/**
 * Maps an HTTP write response to a contract `WriteOutcome`.
 * Per docs/CONTRACTS.md, 404/timeout/5xx are always `uncertain` because the write may have applied.
 */
export function mapWriteOutcome(
  response: RouterResponse,
  options: { nowMs?: number } = {},
): WriteOutcome {
  const { status, headers, data, timedOut } = response;
  if (timedOut || status === 0 || status >= 500) {
    return { kind: "uncertain" };
  }
  if (status >= 200 && status < 300) {
    return { kind: "accepted" };
  }
  if (isRateLimitResponse(status, headers, data)) {
    const afterMs = resolveAfterMs(response, options.nowMs);
    return afterMs === undefined ? { kind: "retry_later" } : { kind: "retry_later", afterMs };
  }
  if (status === 401) {
    return { kind: "needs_person", reason: "reconnect" };
  }
  if (status === 403) {
    return { kind: "needs_person", reason: "permission" };
  }
  if (status === 404) {
    return { kind: "uncertain" };
  }
  if (status === 409 || status === 422) {
    return { kind: "conflict" };
  }
  if (status >= 400 && status < 500) {
    return { kind: "rejected" };
  }
  return { kind: "uncertain" };
}

export function mapReadFailureToProviderError(
  provider: Provider,
  response: RouterResponse,
  options: { nowMs?: number } = {},
): ProviderReadError {
  if (response.timedOut || response.status === 0 || response.status >= 500) {
    return new ProviderReadError(provider, "unavailable");
  }
  if (isRateLimitResponse(response.status, response.headers, response.data)) {
    return new ProviderReadError(provider, "unavailable", resolveAfterMs(response, options.nowMs));
  }
  if (response.status === 401) {
    return new ProviderReadError(provider, "reconnect");
  }
  if (response.status === 403) {
    return new ProviderReadError(provider, "permission");
  }
  return new ProviderReadError(provider, "unavailable");
}
