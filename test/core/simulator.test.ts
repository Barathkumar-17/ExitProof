import assert from "node:assert/strict";
import { test } from "node:test";
import { actions, targetSchema, type ActionId, type ClaimedStep, type StepState, type StepStore, type Target } from "../../src/core/contracts";
import { StepExecutor } from "../../src/execution/executor";
import { createSimulatedAdapters, createWorld } from "../../src/simulator";
import { faultNames, parseFault, withFault, type FaultName } from "../../src/simulator/faults";
import { adapterContract } from "./adapter-contract";

adapterContract("Simulated GitHub", () => createSimulatedAdapters().github, { leaverId: "leaver-gh", successorId: "successor-gh" });
adapterContract("Simulated Clerk", () => createSimulatedAdapters().clerk, { leaverId: "user-leaver", successorId: "user-successor" });
adapterContract("Simulated Asana", () => createSimulatedAdapters().asana, { leaverId: "as-leaver", successorId: "as-successor" });

const targets: Partial<Record<ActionId, Target>> = {
  GH1: { actionId: "GH1", params: { org: "demo-org", username: "leaver-gh" } },
  GH3: { actionId: "GH3", params: { owner: "demo-org", repo: "demo-repo", keyId: "101" } },
  CL1: { actionId: "CL1", params: { userId: "user-leaver" } },
  AS1: { actionId: "AS1", params: { projectGid: "900", userGid: "as-leaver" } },
};
test("AS1 requires a trusted read of the exact private project and leaver", async () => {
  const world = createWorld();
  const adapter = createSimulatedAdapters(world).asana;
  const target = targets.AS1!;
  assert.equal(targetSchema.safeParse({ actionId: "AS1", params: { workspaceGid: "900", userGid: "as-leaver" } }).success, false);
  assert.equal((await adapter.observe(target)).kind, "not_at_target");
  assert.equal((await adapter.apply(target)).kind, "accepted");
  assert.deepEqual(world.project.members, ["as-successor"]);
  assert.equal((await adapter.observe(target)).kind, "at_target");
  for (const params of [{ projectGid: "other", userGid: "as-leaver" }, { projectGid: "900", userGid: "other" }]) {
    assert.equal((await adapter.observe({ actionId: "AS1", params })).kind, "inconclusive");
    assert.equal((await adapter.apply({ actionId: "AS1", params })).kind, "needs_person");
  }
  const failed = withFault(adapter, { name: "rate_limit", actionId: "AS1" }, () => assert.fail());
  assert.equal((await failed.observe(target)).kind, "inconclusive");
  world.project.private = false;
  assert.equal((await adapter.observe(target)).kind, "inconclusive");
  assert.equal((await adapter.apply(target)).kind, "needs_person");
  await assert.rejects(adapter.discover({ leaverId: "as-leaver", successorId: "as-successor" }), { reason: "permission" });
  assert.deepEqual(world.writes, ["AS1"]);
});

test("AS1 blocks a non-owner and an inactive owner even after discovery", async () => {
  const world = createWorld();
  const adapter = createSimulatedAdapters(world).asana;
  assert.equal((await adapter.checkConnection()).isAdmin, true);
  const items = await adapter.discover({ leaverId: "as-leaver", successorId: "as-successor" });
  assert.deepEqual(items.find(i => i.kind === "membership")?.target, targets.AS1);
  for (const owner of [{ ownerGid: "other", connectedActive: true }, { ownerGid: "as-successor", connectedActive: false }]) {
    Object.assign(world.project, owner);
    assert.equal((await adapter.checkConnection()).isAdmin, false);
    assert.equal((await adapter.apply(targets.AS1!)).kind, "needs_person");
  }
  assert.deepEqual(world.writes, []);
  assert.ok(world.project.members.includes("as-leaver"));
});

class Crash extends Error {}
async function run(name: FaultName, actionId: ActionId) {
  const target = targets[actionId]!, world = createWorld();
  const real = createSimulatedAdapters(world)[actions[actionId].provider];
  const adapter = withFault(real, { name, actionId }, () => { throw new Crash(); });
  let state: StepState = "pending", attempts = 0, checkFailures = 0, reason: string | undefined, down = false;
  const store: StepStore = {
    beginAttempt: async () => { attempts++; checkFailures = 0; },
    move: async (_s, to, d) => {
      if (down) throw new Crash();
      state = to; reason = d?.reason; if (d?.checkFailed) checkFailures++; return to;
    },
  };
  // A crash stops the whole worker, so nothing after it may be saved.
  const writer = { apply: async (t: Target) => { try { return await adapter.apply(t); } catch (e) { down = true; throw e; } } };
  const executor = new StepExecutor(adapter, writer, store, { delayMs: () => 0 });
  for (let i = 0; i < 20; i++) {
    const now = state as StepState;
    if (now === "done" || now === "failed") break;
    if (now === "paused") { state = "needs_check"; reason = undefined; attempts = 0; checkFailures = 0; }
    const claimed: "running" | "needs_check" = (state as StepState) === "running" || (state as StepState) === "needs_check" ? "needs_check" : "running";
    state = claimed;
    const step: ClaimedStep = { id: "1", target, state: claimed, attempts, checkFailures, leaseVersion: i, ...(reason ? { reason } : {}) };
    try { await executor.handle(step); } catch (e) { if (!(e instanceof Crash)) throw e; down = false; }
  }
  return { state: state as StepState, writes: world.writes.length, first: (await adapter.observe(target)).kind, second: (await adapter.observe(target)).kind };
}
for (const name of faultNames) for (const actionId of ["GH1", "GH3", "CL1", "AS1"] as const)
  test(`${name} on ${actionId}: finishes with one write`, async () => {
    const result = await run(name, actionId);
    assert.equal(result.state, "done"); assert.equal(result.writes, 1); assert.equal(result.second, "at_target");
    if (name === "stale_read") assert.equal(result.first, "not_at_target");
  });
test("simulated changes survive a restart when saved", async () => {
  let saved = "";
  const target = targets.GH3!;
  await createSimulatedAdapters(createWorld(), async (w) => { saved = JSON.stringify(w); }).github.apply(target);
  const restarted = createSimulatedAdapters(JSON.parse(saved));
  assert.equal((await restarted.github.observe(target)).kind, "at_target");
});
test("FAULT values are checked", () => {
  assert.deepEqual(parseFault("crash_after_write:GH3"), { name: "crash_after_write", actionId: "GH3" });
  assert.equal(parseFault(""), null); assert.throws(() => parseFault("crash:GH3"));
});
