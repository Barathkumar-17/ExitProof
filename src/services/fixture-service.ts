// In-memory service for UI work. Reads advance a case, so the screens change.
import { createHash } from "node:crypto";
import { predict } from "../core/simulation";
import { AppError, SCOPE_NOTE, type CaseService, type CaseView, type ReportView } from "../core/api";
const at = "2026-12-31T08:00:00.000Z";
const person = (name: string, email: string, githubUsername: string) => ({ name, email, githubUsername });

export function sampleCase(id = "case-1"): CaseView {
  const item = (iid: string, provider: "github" | "clerk" | "asana", actionId: "GH1" | "GH3" | "GH4" | "CL1" | "AS1" | "AS2", kind: "membership" | "account" | "deploy_key" | "issue" | "task", label: string, extra = {}) =>
    ({ id: iid, provider, actionId, kind, label, ownership: "leaver" as const, lastUsedAt: null, warnings: [] as string[], result: null, ...extra });
  return {
    id, status: "awaiting_approval",
    leaver: person("Sample Leaver", "leaver@example.com", "leaver-gh"),
    successor: person("Sample Successor", "successor@example.com", "successor-gh"),
    identities: (["github", "clerk", "asana"] as const).flatMap((provider) => (["leaver", "successor"] as const).map((role) =>
      ({ id: `${role}-${provider}`, role, provider, label: `${role}@example.com`, confidence: "exact" as const, confirmed: true }))),
    items: [
      item("i1", "github", "GH1", "membership", "GitHub organization"),
      item("i2", "github", "GH3", "deploy_key", "Deploy key: old-laptop", { lastUsedAt: "2026-12-30T09:00:00.000Z", warnings: ["This key was used recently. Deleting it may break a deployment."] }),
      item("i3", "github", "GH3", "deploy_key", "Deploy key: legacy-server", { ownership: "unknown", warnings: ["GitHub does not say who added this key."] }),
      item("i4", "github", "GH4", "issue", "Fix login"),
      item("i5", "clerk", "CL1", "account", "Internal app account"),
      item("i6", "asana", "AS1", "membership", "Private Asana project"),
      item("i7", "asana", "AS2", "task", "Launch list"),
    ],
    blockers: [], plan: null, steps: [], createdAt: at, updatedAt: at,
  };
}
/** Fixed examples for states the normal sample flow does not reach. */
export function stateExamples(): CaseView[] {
  const steps = (c: CaseView, states: CaseView["steps"][number]["state"][]): CaseView["steps"] =>
    c.items.slice(0, states.length).map((i, n) => ({ id: `${c.id}-step-${n + 1}`, itemId: i.id, provider: i.provider, actionId: i.actionId, label: i.label, order: n + 1,
      state: states[n]!, reason: states[n] === "paused" ? "reconnect" : states[n] === "failed" ? "retry_limit" : null, attempts: 2, nextRunAt: states[n] === "retry_wait" ? "2026-12-31T08:05:00.000Z" : null, updatedAt: at }));
  const plan = (id: string): CaseView["plan"] => ({ id: `${id}-plan-1`, version: 1, hash: "sample-hash-1", selectedKeyIds: ["i2"], warnings: [], approvedAt: at, approvedBy: "admin@example.com" });
  const paused = sampleCase("example-paused"); paused.status = "paused"; paused.plan = plan(paused.id); paused.steps = steps(paused, ["done", "paused"]);
  const mixed = sampleCase("example-mixed"); mixed.status = "running"; mixed.plan = plan(mixed.id); mixed.steps = steps(mixed, ["done", "retry_wait", "needs_check", "failed", "running", "pending"]);
  const uncertain = sampleCase("example-uncertain"); uncertain.blockers = ["Confirm the Asana account before planning."];
  uncertain.identities = uncertain.identities.map((i) => i.id === "leaver-asana" ? { ...i, id: "uncertain-asana", confidence: "uncertain", confirmed: false } : { ...i, id: `uncertain-${i.id}` });
  return [paused, mixed, uncertain];
}
export class FixtureCaseService implements CaseService {
  private readonly cases = new Map<string, CaseView>([sampleCase(), ...stateExamples()].map((c) => [c.id, c]));
  private next = 2;
  private find(id: string): CaseView {
    const found = this.cases.get(id);
    if (!found) throw new AppError("NOT_FOUND", "Case not found.");
    return found;
  }
  private by(test: (c: CaseView) => boolean): CaseView {
    const found = [...this.cases.values()].find(test);
    if (!found) throw new AppError("NOT_FOUND", "Record not found.");
    return found;
  }
  private finish(c: CaseView): void {
    for (const i of c.items) {
      const done = c.steps.some((s) => s.itemId === i.id && s.state === "done");
      const verdict = done ? "closed" : i.ownership === "unknown" ? "unknown" : "still_open";
      i.result = { verdict, reason: done ? "Fresh read confirms closure." : "No approved change was completed.", evidence: "Sample evidence", checkedAt: new Date().toISOString() };
    }
    c.status = c.items.every((i) => i.result?.verdict === "closed") ? "complete" : "complete_with_gaps";
  }
  private advance(c: CaseView): void {
    if (c.id.startsWith("example-")) return; // examples keep their state
    if (c.status === "discovering") c.status = "awaiting_approval";
    else if (c.status === "running") {
      const step = c.steps.find((s) => s.state === "running") ?? c.steps.find((s) => s.state === "pending");
      if (step) { if (step.state === "running") step.state = "done"; else { step.state = "running"; step.attempts = 1; } }
      if (c.steps.every((s) => s.state === "done" || s.state === "failed")) c.status = "verifying";
    } else if (c.status === "verifying") this.finish(c);
    c.updatedAt = new Date().toISOString();
  }
  async list() {
    return [...this.cases.values()].map((c) => ({
      id: c.id, leaverName: c.leaver.name, status: c.status, createdAt: c.createdAt,
      openGaps: c.items.filter((i) => i.result && i.result.verdict !== "closed").length,
      lastCheckedAt: c.items.find((i) => i.result)?.result?.checkedAt ?? null,
    }));
  }
  async get(id: string) { const c = this.find(id); this.advance(c); return structuredClone(c); }
  async report(id: string): Promise<ReportView> {
    const c = this.find(id);
    const count = (v: string) => c.items.filter((i) => i.result?.verdict === v).length;
    return structuredClone({ caseId: id, status: c.status, leaverName: c.leaver.name,
      approvedBy: c.plan?.approvedBy ?? null, approvedAt: c.plan?.approvedAt ?? null,
      counts: { closed: count("closed"), still_open: count("still_open"), unknown: count("unknown") },
      items: c.items, scope: SCOPE_NOTE, generatedAt: new Date().toISOString() });
  }
  async create(input: Parameters<CaseService["create"]>[0]) {
    const c: CaseView = { ...sampleCase(`case-${this.next++}`), ...input, status: "draft", createdAt: new Date().toISOString() };
    this.cases.set(c.id, c); return structuredClone(c);
  }
  async discover(id: string) { const c = this.find(id); if (!["draft", "awaiting_approval"].includes(c.status)) throw new AppError("INVALID_STATE", "Access can be read only before approval."); c.plan = null; c.steps = []; c.status = "discovering"; return structuredClone(c); }
  async confirmIdentity(id: string) { const c = this.by((x) => x.identities.some((i) => i.id === id)); c.identities.find((i) => i.id === id)!.confirmed = true; c.blockers = []; return structuredClone(c); }
  async createPlan(id: string, selectedKeyIds: string[]) {
    const c = this.find(id);
    if (c.status !== "awaiting_approval") throw new AppError("INVALID_STATE", "This case is not ready to plan.");
    if (c.blockers.length) throw new AppError("PLAN_BLOCKED", c.blockers.join(" "));
    const keys = c.items.filter((i) => i.kind === "deploy_key").map((i) => i.id);
    if (selectedKeyIds.some((k) => !keys.includes(k))) throw new AppError("INVALID_INPUT", "Unknown deploy key.");
    const version = (c.plan?.version ?? 0) + 1;
    const snapshot = createHash("sha256").update(JSON.stringify(c.items)).digest("hex");
    c.plan = { id: `${id}-plan-${version}`, version, hash: createHash("sha256").update(JSON.stringify([id, version, snapshot, selectedKeyIds])).digest("hex"), selectedKeyIds, warnings: [], approvedAt: null, approvedBy: null };
    c.steps = c.items.filter((i) => i.kind !== "deploy_key" || selectedKeyIds.includes(i.id))
      .map((i, n) => ({ id: `${c.plan!.id}-step-${n + 1}`, itemId: i.id, provider: i.provider, actionId: i.actionId, label: i.label, order: n + 1, state: "pending", reason: null, attempts: 0, nextRunAt: null, updatedAt: new Date().toISOString() }));
    c.plan.simulation = predict(c, snapshot);
    c.plan.stale = false;
    return structuredClone(c);
  }
  async approvePlan(planId: string, hash: string, o: Parameters<CaseService["approvePlan"]>[2]) {
    const c = this.by((x) => x.plan?.id === planId);
    if (c.plan!.hash !== hash || c.plan!.simulation?.snapshot !== createHash("sha256").update(JSON.stringify(c.items)).digest("hex")) throw new AppError("PLAN_CHANGED", "The plan changed. Review the new version before approving.");
    if (c.status !== "awaiting_approval") throw new AppError("INVALID_STATE", "This plan is already approved.");
    c.plan!.approvedAt = new Date().toISOString(); c.plan!.approvedBy = o.actor.email; c.status = "running"; return structuredClone(c);
  }
  async resume(id: string, provider: string) { const c = this.find(id); for (const s of c.steps) if (s.provider === provider && s.state === "paused") { s.state = "needs_check"; s.reason = null; } c.status = "running"; return structuredClone(c); }
  async skip(stepId: string) {
    const c = this.by((x) => x.steps.some((s) => s.id === stepId)); const s = c.steps.find((x) => x.id === stepId)!;
    if (s.state !== "paused") throw new AppError("INVALID_STATE", "Only a paused step can be skipped.");
    s.state = "failed"; s.reason = "skipped"; return structuredClone(c);
  }
  async verify(id: string) { const c = this.find(id); if (!["complete", "complete_with_gaps"].includes(c.status)) throw new AppError("INVALID_STATE", "The case has not finished."); c.status = "verifying"; return structuredClone(c); }
}
