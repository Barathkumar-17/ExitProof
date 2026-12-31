// Everything the AI may see: action codes, statuses, counts and known reason codes. No free text.
import { z } from "zod";
import type { CaseView, ReportView } from "../core/api";
import { providers } from "../core/contracts";

const action = z.enum(["GH1", "GH3", "GH4", "CL1", "AS1", "AS2"]);
const count = z.number().int().nonnegative().max(10_000);
export const pauseReasons = ["reconnect", "permission", "conflict", "cannot_verify", "other"] as const;

export const factsSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("plan"), steps: z.array(z.strictObject({ action, count })).max(6), keysKept: count, warningCount: count }),
  z.strictObject({ kind: z.literal("pause"), steps: z.array(z.strictObject({ action, provider: z.enum(providers), reason: z.enum(pauseReasons), attempts: count })).min(1).max(50) }),
  z.strictObject({ kind: z.literal("report"), closed: count, stillOpen: count, unknown: count, keysKept: count, notClosed: z.array(z.strictObject({ action, verdict: z.enum(["still_open", "unknown"]), count })).max(12) }),
]);
export type Facts = z.infer<typeof factsSchema>;

/** Counts equal values, in a fixed order so the same case gives the same facts. */
function tally<T extends object>(entries: T[]): (T & { count: number })[] {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(JSON.stringify(entry), (counts.get(JSON.stringify(entry)) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([key, n]) => ({ ...(JSON.parse(key) as T), count: n }));
}

export function planFacts(view: CaseView): Extract<Facts, { kind: "plan" }> | null {
  if (!view.plan) return null;
  const selected = view.plan.selectedKeyIds;
  return {
    kind: "plan",
    steps: tally(view.steps.map((s) => ({ action: s.actionId }))),
    keysKept: view.items.filter((i) => i.kind === "deploy_key" && !selected.includes(i.id)).length,
    warningCount: view.plan.warnings.length + view.items.reduce((sum, i) => sum + i.warnings.length, 0),
  };
}

export function pauseFacts(view: CaseView): Extract<Facts, { kind: "pause" }> | null {
  const steps = view.steps.filter((s) => s.state === "paused").map((s) => ({
    action: s.actionId,
    provider: s.provider,
    reason: pauseReasons.find((r) => r === s.reason) ?? "other",
    attempts: s.attempts,
  }));
  return steps.length ? { kind: "pause", steps } : null;
}

export function reportFacts(report: ReportView, keysKept = 0): Extract<Facts, { kind: "report" }> {
  const notClosed = report.items.flatMap((i) => {
    const verdict = i.result?.verdict ?? "unknown";
    return verdict === "closed" ? [] : [{ action: i.actionId, verdict }];
  });
  return { kind: "report", closed: report.counts.closed, stillOpen: report.counts.still_open, unknown: report.counts.unknown, keysKept, notClosed: tally(notClosed) };
}
