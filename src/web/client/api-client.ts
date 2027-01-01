// The browser's typed view of the HTTP API. Every reply is checked against the shared schema.
import type { z } from "zod";
import { caseViewSchema, reportSchema, type CaseView, type CreateCase, type ErrorCode, type ReportView } from "../../core/api";
import type { Provider } from "../../core/contracts";
import { timelineSchema, type Moment } from "../../core/timeline";

export class ApiError extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly requestId?: string) { super(message); }
}
type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;

const toSignIn = () => window.location.assign("/sign-in");

export function createClient(fetcher: Fetcher = (path, init) => fetch(path, init), onUnauthenticated: () => void = toSignIn) {
  async function send<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetcher(path, { cache: "no-store", ...init });
    } catch {
      throw new ApiError("INTERNAL", "Could not reach ExitProof. Check your connection and try again.");
    }
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = (json as { error?: { code: ErrorCode; message: string; requestId: string } } | null)?.error;
      if (response.status === 401) onUnauthenticated();
      throw new ApiError(error?.code ?? "INTERNAL", error?.message ?? "Something went wrong. Try again.", error?.requestId);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new ApiError("INTERNAL", "ExitProof sent a reply this page cannot read. Reload the page.");
    return parsed.data;
  }

  const post = (body?: unknown, key?: string): RequestInit => ({
    method: "POST",
    headers: { ...(body !== undefined && { "Content-Type": "application/json" }), ...(key && { "Idempotency-Key": key }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const casePath = (id: string) => `/api/cases/${encodeURIComponent(id)}`;
  const change = (path: string, body?: unknown, key?: string): Promise<CaseView> => send(path, caseViewSchema, post(body, key));

  return {
    get: (id: string): Promise<CaseView> => send(casePath(id), caseViewSchema),
    report: (id: string): Promise<ReportView> => send(`${casePath(id)}/report`, reportSchema),
    timeline: (id: string): Promise<Moment[]> => send(`${casePath(id)}/timeline`, timelineSchema),
    create: (input: CreateCase, key: string) => change("/api/cases", input, key),
    discover: (id: string) => change(`${casePath(id)}/discover`),
    confirmIdentity: (identityId: string) => change(`/api/identities/${encodeURIComponent(identityId)}/confirm`),
    createPlan: (id: string, selectedKeyIds: string[]) => change(`${casePath(id)}/plans`, { selectedKeyIds }),
    // The same plan and hash always reuse one key, so a repeated click cannot approve twice.
    approve: (planId: string, planHash: string) => change(`/api/plans/${encodeURIComponent(planId)}/approve`, { planHash }, `approve:${planId}:${planHash}`),
    resume: (id: string, provider: Provider) => change(`${casePath(id)}/resume`, { provider }),
    skip: (stepId: string) => change(`/api/steps/${encodeURIComponent(stepId)}/skip`),
    verify: (id: string) => change(`${casePath(id)}/verify`),
  };
}
