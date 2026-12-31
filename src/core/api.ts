// SHARED CONTRACT. JSON used by the web app and returned by CaseService.
import { simulationSchema } from "./prediction";
import { z } from "zod";
import { providers, stepStates, type Provider } from "./contracts";

export const caseStatuses = ["draft", "discovering", "awaiting_approval", "running", "paused", "verifying", "complete", "complete_with_gaps"] as const;
export const verdicts = ["closed", "still_open", "unknown"] as const;
const provider = z.enum(providers);
const time = z.iso.datetime();
const actionId = z.enum(["GH1", "GH3", "GH4", "CL1", "AS1", "AS2"]);

const person = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email(),
  githubUsername: z.string().trim().regex(/^[A-Za-z0-9-]{1,39}$/),
});
export const createCaseSchema = z.object({ leaver: person, successor: person })
  .refine((c) => c.leaver.email.toLowerCase() !== c.successor.email.toLowerCase()
    && c.leaver.githubUsername.toLowerCase() !== c.successor.githubUsername.toLowerCase(),
  { message: "The successor must be a different person." });
export const createPlanSchema = z.object({ selectedKeyIds: z.array(z.string()) });
export const approvePlanSchema = z.object({ planHash: z.string().min(1) });
export const resumeSchema = z.object({ provider });

export const caseSummarySchema = z.object({
  id: z.string(), leaverName: z.string(), status: z.enum(caseStatuses),
  openGaps: z.number().int().nonnegative(), lastCheckedAt: time.nullable(), createdAt: time,
});
export const identitySchema = z.object({
  id: z.string(), role: z.enum(["leaver", "successor"]), provider,
  label: z.string(), confidence: z.enum(["exact", "uncertain"]), confirmed: z.boolean(),
});
export const itemSchema = z.object({
  id: z.string(), provider, actionId,
  capturedAt: z.iso.datetime().nullable().optional(),
  kind: z.enum(["membership", "account", "deploy_key", "issue", "task"]),
  label: z.string(), ownership: z.enum(["leaver", "unknown"]),
  lastUsedAt: time.nullable(), warnings: z.array(z.string()),
  /** null until the first verification finishes. */
  result: z.object({ verdict: z.enum(verdicts), reason: z.string(), evidence: z.string(), checkedAt: time }).nullable(),
});
export const stepSchema = z.object({
  id: z.string(), itemId: z.string(), provider, actionId, label: z.string(),
  order: z.number().int().positive(), state: z.enum(stepStates),
  reason: z.string().nullable(), attempts: z.number().int().nonnegative(),
  nextRunAt: time.nullable(), updatedAt: time,
});
export const planSchema = z.object({
  simulation: simulationSchema.optional(), stale: z.boolean().optional(),
  id: z.string(), version: z.number().int().positive(), hash: z.string(),
  selectedKeyIds: z.array(z.string()), warnings: z.array(z.string()),
  approvedAt: time.nullable(), approvedBy: z.string().nullable(),
});
export const caseViewSchema = z.object({
  id: z.string(), status: z.enum(caseStatuses),
  leaver: person, successor: person,
  identities: z.array(identitySchema), items: z.array(itemSchema),
  /** Reasons a plan cannot be made. Empty means planning is allowed. */
  blockers: z.array(z.string()),
  plan: planSchema.nullable(), steps: z.array(stepSchema),
  createdAt: time, updatedAt: time,
});
export const reportSchema = z.object({
  caseId: z.string(), status: z.enum(caseStatuses),
  leaverName: z.string(), approvedBy: z.string().nullable(), approvedAt: time.nullable(),
  counts: z.object({ closed: z.number(), still_open: z.number(), unknown: z.number() }),
  items: z.array(itemSchema), scope: z.string(), generatedAt: time,
});
export type CreateCase = z.infer<typeof createCaseSchema>;
export type CaseSummary = z.infer<typeof caseSummarySchema>;
export type CaseView = z.infer<typeof caseViewSchema>;
export type ReportView = z.infer<typeof reportSchema>;
export type Verdict = (typeof verdicts)[number];
export type CaseStatus = (typeof caseStatuses)[number];

export const SCOPE_NOTE = "Checks cover one GitHub organization and repository, one Clerk instance and one private Asana project. Asana workspace membership and access as a task collaborator are not checked. GitHub outside-collaborator access and copied data are not checked.";

export const errorStatus = {
  INVALID_INPUT: 400, UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404,
  PLAN_CHANGED: 409, INVALID_STATE: 409, PLAN_BLOCKED: 422, INTERNAL: 500,
} as const;
export type ErrorCode = keyof typeof errorStatus;
export class AppError extends Error {
  constructor(readonly code: ErrorCode, message: string) { super(message); }
}
export type ErrorBody = { error: { code: ErrorCode; message: string; requestId: string } };

export type Actor = { email: string };
export type WriteOptions = { actor: Actor; idempotencyKey?: string };
/** The web app calls only this. Missing records throw AppError("NOT_FOUND"). */
export interface CaseService {
  list(): Promise<CaseSummary[]>;
  get(caseId: string): Promise<CaseView>;
  report(caseId: string): Promise<ReportView>;
  create(input: CreateCase, options: WriteOptions): Promise<CaseView>;
  discover(caseId: string, options: WriteOptions): Promise<CaseView>;
  confirmIdentity(identityId: string, options: WriteOptions): Promise<CaseView>;
  createPlan(caseId: string, selectedKeyIds: string[], options: WriteOptions): Promise<CaseView>;
  approvePlan(planId: string, planHash: string, options: WriteOptions): Promise<CaseView>;
  resume(caseId: string, service: Provider, options: WriteOptions): Promise<CaseView>;
  skip(stepId: string, options: WriteOptions): Promise<CaseView>;
  verify(caseId: string, options: WriteOptions): Promise<CaseView>;
}
