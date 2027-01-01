// Shared contract between the engine and the provider adapters. Change code, tests and docs/CONTRACTS.md together.
import { z } from "zod";

export const providers = ["github", "clerk", "asana"] as const;
export type Provider = (typeof providers)[number];

const id = z.string().min(1);
export const targetSchema = z.discriminatedUnion("actionId", [
  z.object({ actionId: z.literal("GH1"), params: z.object({ org: id, username: id }) }),
  z.object({ actionId: z.literal("GH3"), params: z.object({ owner: id, repo: id, keyId: id }) }),
  z.object({ actionId: z.literal("GH4"), params: z.object({ owner: id, repo: id, issueNumber: id, leaver: id, successor: id }) }),
  z.object({ actionId: z.literal("CL1"), params: z.object({ userId: id }) }),
  z.object({ actionId: z.literal("AS1"), params: z.object({ projectGid: id, userGid: id }) }),
  z.object({ actionId: z.literal("AS2"), params: z.object({ taskGid: id, successorGid: id }) }),
]);
/** One resource and the state we want. Stored as JSON in steps.target_state. */
export type Target = z.infer<typeof targetSchema>;
export type ActionId = Target["actionId"];

export const actions: Record<ActionId, { provider: Provider; phase: "access" | "handover" }> = {
  GH1: { provider: "github", phase: "access" },
  GH3: { provider: "github", phase: "access" },
  GH4: { provider: "github", phase: "handover" },
  CL1: { provider: "clerk", phase: "access" },
  AS1: { provider: "asana", phase: "access" },
  AS2: { provider: "asana", phase: "handover" },
};

export const stepStates = ["pending", "running", "retry_wait", "needs_check", "paused", "done", "failed"] as const;
export type StepState = (typeof stepStates)[number];

type PersonNeeded = { kind: "needs_person"; reason: "reconnect" | "permission" };
export type Observation =
  | { kind: "at_target"; evidence: string }
  | { kind: "not_at_target"; evidence: string }
  | { kind: "inconclusive"; reason: string; afterMs?: number }
  | PersonNeeded;
export type WriteOutcome =
  | { kind: "accepted" | "conflict" | "uncertain" | "rejected" }
  | { kind: "retry_later"; afterMs?: number }
  | PersonNeeded;

export interface StateReader { observe(target: Target): Promise<Observation>; }
export interface AccessWriter { apply(target: Target): Promise<WriteOutcome>; }

export type Person = { name: string; email: string; githubUsername?: string };
export type ConnectionCheck = {
  connectedUserId: string;
  connectedLabel: string;
  /** Can perform the required removals. Asana requires an active user who owns the project. */
  isAdmin: boolean;
};
export type IdentityMatch = {
  providerUserId: string;
  label: string;
  confidence: "exact" | "uncertain";
  method: "email" | "username" | "suggested";
};
export type DiscoveredItem = {
  kind: "membership" | "account" | "deploy_key" | "issue" | "task";
  externalId: string;
  label: string;
  /** unknown = the service did not say who added it (deploy keys only). */
  ownership: "leaver" | "unknown";
  /** Provider user ID or username before any change. */
  originalOwner: string | null;
  lastUsedAt: string | null;
  warnings: string[];
  /** Why no step can be made, such as a successor who cannot be assigned. */
  blocker: string | null;
  target: Target;
};
export type DiscoveryInput = { leaverId: string; successorId: string | null };

/**
 * AS1 is at_target only after a trusted read of the private project excludes the leaver.
 * One per service. Expected failures are returned as outcomes, never thrown.
 * checkConnection, findPerson and discover throw ProviderReadError instead,
 * because discovery has no partial result.
 */
export interface ProviderAdapter extends StateReader, AccessWriter {
  readonly provider: Provider;
  checkConnection(): Promise<ConnectionCheck>;
  findPerson(person: Person): Promise<IdentityMatch[]>;
  /** Must read every page. Must not change anything. */
  discover(input: DiscoveryInput): Promise<DiscoveredItem[]>;
}
export type AdapterRegistry = Record<Provider, ProviderAdapter>;

export class ProviderReadError extends Error {
  constructor(
    readonly provider: Provider,
    readonly reason: "reconnect" | "permission" | "unavailable",
    readonly afterMs?: number,
  ) { super(`${provider}: ${reason}`); }
}

export type ClaimedStep = Readonly<{
  id: string;
  target: Target;
  state: "running" | "needs_check";
  attempts: number;
  checkFailures: number;
  leaseVersion: number;
  reason?: string;
}>;
export type StepDetail = { reason?: string; delayMs?: number; checkFailed?: boolean };
export interface StepStore {
  /** Saves the attempt and renews the lease. Throws if the lease was lost. */
  beginAttempt(step: ClaimedStep): Promise<void>;
  /** Saves the new state and clears the lease. Throws if the lease was lost. */
  move(step: ClaimedStep, to: StepState, detail?: StepDetail): Promise<StepState>;
}
export interface RetryPolicy { delayMs(attempt: number, providerDelayMs?: number): number; }
