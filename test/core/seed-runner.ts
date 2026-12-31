import { actions, providers, type ClaimedStep, type StepState, type Target } from "../../src/core/contracts";
import { StepExecutor } from "../../src/execution/executor";
import { Backoff } from "../../src/execution/retry";
import { buildPlan, type PlanInput } from "../../src/services/planner";
import { checkObservation } from "../../src/services/verifier";
import { createSimulatedAdapters, createWorld } from "../../src/simulator";

const events = ["normal", "crash", "lost_response", "timeout", "rate_limit", "expired_login",
  "stale_read", "lost_lease", "database_error", "failed_read", "reject"] as const;
type Event = typeof events[number];
export type EventChoice = { fault: Event; pick: number };
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export function generate(seed: number): EventChoice[] {
  const next = random(seed);
  return Array.from({ length: 10 }, () => ({
    fault: events[Math.floor(next() * events.length)]!, pick: Math.floor(next() * 1000),
  }));
}

async function samplePlan() {
  const registry = createSimulatedAdapters();
  const input: PlanInput = { caseId: "seed", version: 1, matches: {}, connections: {}, items: [], selectedKeyIds: [] };
  for (const provider of providers) {
    const adapter = registry[provider];
    const leaver = (await adapter.findPerson({ name: "Sample", email: "leaver@example.com" }))[0]!;
    const connection = await adapter.checkConnection();
    input.connections[provider] = connection;
    input.matches[provider] = { ...leaver, confirmed: true };
    for (const item of await adapter.discover({ leaverId: leaver.providerUserId, successorId: connection.connectedUserId })) {
      const id = provider + ":" + item.externalId;
      input.items.push({ ...item, id, snapshotId: id });
      if (item.kind === "deploy_key" && item.ownership === "leaver") input.selectedKeyIds.push(id);
    }
  }
  return buildPlan(input);
}
const planned = samplePlan();
type Row = {
  id: string; target: Target; dependencies: string[]; state: StepState; attempts: number;
  checkFailures: number; lease: number; at: number; reason?: string; effects: number;
  needsRead: boolean; stale: boolean; rejected: boolean;
};
class Interrupted extends Error {}
function invariant(value: unknown, name: string): asserts value {
  if (!value) throw new Error(name);
}

export async function exercise(seed: number, sequence = generate(seed)) {
  const plan = await planned;
  const world = createWorld();
  const registry = createSimulatedAdapters(world);
  const retry = new Backoff(random(seed));
  const rows: Row[] = plan.steps.map(step => ({
    id: step.itemId, target: step.target, dependencies: step.dependsOn, state: "pending", attempts: 0,
    checkFailures: 0, lease: 0, at: 0, effects: 0, needsRead: false, stale: false, rejected: false,
  }));
  const done = (r: Row) => r.state === "done" || r.state === "failed";
  const ready = (r: Row) => r.dependencies.every(id => rows.some(p => p.id === id && done(p)));
  let now = 0;
  let approved = false;
  const eligible = () => rows.filter(r => approved && !done(r) && r.state !== "paused" && ready(r));
  invariant(!eligible().length && !world.writes.length, "unapproved work");
  approved = true;
  let ticks = 0;
  const log: string[] = [];
  for (; rows.some(r => !done(r)); ticks++) {
    invariant(ticks < 150, "no termination");
    let available = eligible();
    if (!available.length) {
      const paused = rows.find(r => r.state === "paused");
      invariant(paused?.reason && ["reconnect", "cannot_verify", "permission", "conflict"].includes(paused.reason), "lost work");
      // Model a person reconnecting and resuming just this service.
      paused.state = "needs_check";
      paused.attempts = paused.checkFailures = 0;
      paused.reason = undefined;
      paused.at = now;
      available = eligible();
    }
    now = Math.max(now, Math.min(...available.map(r => r.at)));
    const options = available.filter(r => r.at <= now);
    const { pick, fault } = sequence[ticks] ?? { pick: 0, fault: "normal" };
    const row = options[pick % options.length]!;
    const adapter = registry[actions[row.target.actionId].provider];
    const claim: ClaimedStep = {
      id: row.id, target: row.target, attempts: row.attempts, checkFailures: row.checkFailures,
      state: row.state === "needs_check" ? "needs_check" : "running", leaseVersion: ++row.lease, reason: row.reason,
    };
    let interrupted = false, attempt = false, violation = "";
    const executor = new StepExecutor({
      async observe(target) {
        if (fault === "expired_login") return { kind: "needs_person", reason: "reconnect" };
        if (fault === "failed_read") return { kind: "inconclusive", reason: "unavailable" };
        row.needsRead = false;
        if (fault === "stale_read" && !row.stale) {
          row.stale = true;
          return { kind: "not_at_target", evidence: "Old observation" };
        }
        return adapter.observe(target);
      },
    }, {
      async apply(target) {
        // StepExecutor treats thrown provider errors as uncertain. Check violations outside that boundary.
        if (!approved || !attempt || claim.leaseVersion !== row.lease) violation = "unapproved write";
        if (!ready(row)) violation = "dependency order";
        if (row.needsRead) violation = "retry without read";
        row.needsRead = true;
        if (fault === "timeout") return { kind: "uncertain" };
        if (fault === "rate_limit") return { kind: "retry_later", afterMs: 500 };
        if (fault === "reject") { row.rejected = true; return { kind: "rejected" }; }
        const result = await adapter.apply(target);
        row.effects++;
        interrupted = fault === "crash";
        return fault === "lost_response" ? { kind: "uncertain" } : result;
      },
    }, {
      async beginAttempt() {
        if (fault === "lost_lease") { row.lease++; throw new Interrupted(); }
        attempt = true;
        row.attempts++;
        row.checkFailures = 0;
      },
      async move(_, state, detail = {}) {
        if (interrupted || fault === "database_error" || claim.leaseVersion !== row.lease) throw new Interrupted();
        row.state = state;
        row.reason = detail.reason;
        row.at = now + (detail.delayMs ?? 0);
        if (detail.checkFailed) row.checkFailures++;
        return state;
      },
    }, retry);
    try { await executor.handle(claim); }
    catch (error) {
      if (!(error instanceof Interrupted)) throw error;
      row.state = "needs_check";
      row.checkFailures++;
      row.at = now + 20000;
    }
    log.push([now, row.id, fault, row.state].join("/"));
    invariant(!violation, violation);
    invariant(row.effects <= 1, "repeated effect");
  }

  invariant(rows.length === 8 && world.writes.length === rows.reduce((n, r) => n + r.effects, 0), "lost work");
  invariant(!world.writes.length || approved, "unapproved effect");
  for (const row of rows) {
    const adapter = registry[actions[row.target.actionId].provider];
    const item = { id: row.id, target: row.target, completed: row.state === "done", mismatch: false, unowned: false };
    const outcome = await checkObservation(item, adapter);
    invariant((outcome.verdict === "closed") === (row.effects === 1), "false closure");
    invariant(row.state === "done" ? row.effects === 1 : row.rejected || row.reason === "retry_limit", "lost work");
    const failed = await checkObservation(item, { async observe() { return { kind: "inconclusive", reason: "missing" }; } });
    invariant(failed.verdict === "unknown", "failed read proved closure");
  }
  return log;
}

// Exhaust every shorter subsequence in length order, preserving fault order and scheduler choices.
export async function shortest<T>(sequence: T[], fails: (candidate: T[]) => Promise<boolean>) {
  for (let size = 0; size < sequence.length; size++) {
    for (let mask = 0; mask < 2 ** sequence.length; mask++) {
      const candidate = sequence.filter((_, i) => mask & (1 << i));
      if (candidate.length === size && await fails(candidate)) return candidate;
    }
  }
  return sequence;
}

export async function runSeed(seed: number) {
  const sequence = generate(seed);
  try { return await exercise(seed, sequence); }
  catch (error) {
    const reason = error instanceof Error ? error.message : "unknown";
    const minimal = await shortest(sequence, async choices => {
      try { await exercise(seed, choices); return false; }
      catch (e) { return e instanceof Error && e.message === reason; }
    });
    throw new Error(`Seed ${seed}: ${reason}. Replay npm run faults:replay -- --seed ${seed}. Shortest: ${JSON.stringify(minimal)}`);
  }
}
