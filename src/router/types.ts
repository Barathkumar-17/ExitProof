import type { Provider } from "../core/contracts";

export type HttpMethod = "GET" | "POST" | "PUT" | "DELETE";

export type AllowedRoute = Readonly<{
  name: RouteName;
  provider: Provider;
  method: HttpMethod;
  /** Normalized path template with `{}` placeholders for matching. */
  pathShape: string;
  /** Canonical path template with named parameters. */
  pathTemplate: string;
  /** Search text passed to Produck's `search` tool. */
  searchQuery: string;
  /** True for any state-changing operation (never retried inside the router). */
  write: boolean;
}>;

export type RouteName =
  | "github.me"
  | "github.repo.get"
  | "github.repo.list"
  | "github.outside.list"
  | "github.member.get"
  | "github.member.list"
  | "github.invitation.list"
  | "github.member.remove"
  | "github.key.list"
  | "github.key.add"
  | "github.key.get"
  | "github.key.delete"
  | "github.issue.list"
  | "github.issue.get"
  | "github.issue.assign"
  | "github.issue.unassign"
  | "github.assignee.check"
  | "clerk.user.list"
  | "clerk.user.get"
  | "clerk.session.list"
  | "clerk.user.ban"
  | "clerk.user.unban"
  | "asana.workspace.members"
  | "asana.user.get"
  | "asana.task.list"
  | "asana.task.get"
  | "asana.task.update"
  | "asana.workspace.remove"
  | "asana.project.get"
  | "asana.project.remove";

export type ResolvedRoute = Readonly<{
  id: string;
  provider: Provider;
  method: HttpMethod;
  /** Route path template returned by the router. */
  path: string;
  /** Caller-specific auth status reported by Produck search. */
  authStatus?: string;
}>;

export type RouterHeaders = Readonly<Record<string, string | undefined>>;

export type RouterRequest = Readonly<{
  route: RouteName;
  pathParams?: Readonly<Record<string, string>>;
  query?: Readonly<Record<string, string | number | boolean | undefined>>;
  body?: unknown;
}>;

export type RouterResponse<T = unknown> = Readonly<{
  /** Upstream provider HTTP status, or 0 for timeout/network failure. */
  status: number;
  data: T;
  headers?: RouterHeaders;
  /** Parsed retry delay in milliseconds when rate-limited. */
  afterMs?: number;
  /** True when the call timed out before a response arrived. */
  timedOut?: boolean;
  /** True when Produck truncated the upstream response body. */
  truncated?: boolean;
}>;

export type ExecuteInput = Readonly<{
  routeId: string;
  spec: AllowedRoute;
  pathParams: Readonly<Record<string, string>>;
  query?: Readonly<Record<string, string | number | boolean>>;
  body?: unknown;
  signal: AbortSignal;
}>;

/**
 * Transport boundary for Produck MCP `search` and `execute`.
 *
 * The live MCP implementation is intentionally left out until P2 records
 * Produck's exact response schema in `docs/PRODUCK-TOOLS.md` and
 * `docs/PROBE-RESULTS.md`.
 */
export interface RouterTransport {
  search(spec: AllowedRoute, signal: AbortSignal): Promise<ResolvedRoute | null>;
  execute(input: ExecuteInput): Promise<RouterResponse>;
}

export interface RouterClient {
  call<T = unknown>(request: RouterRequest): Promise<RouterResponse<T>>;
}
