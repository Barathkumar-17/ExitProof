import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import {
  type CaseService, caseSummarySchema, caseViewSchema, reportSchema, SCOPE_NOTE,
} from "../../src/core/api";
import { Worker } from "../../src/execution/worker";
import { DatabaseCaseService } from "../../src/services/database-service";
import { createTestDb } from "./test-db";

const { db, pool } = await createTestDb();
const service: CaseService = new DatabaseCaseService(pool);
const actor = { email: "admin@example.com" };
const options = { actor };
const keyed = () => ({ actor, idempotencyKey: randomUUID() });
const person = (name: string) => ({ name, email: name + "@example.com", githubUsername: name });
const people = { leaver: person("leaver"), successor: person("successor") };
const invalidState = { code: "INVALID_STATE" };
const invalidInput = { code: "INVALID_INPUT" };
const changed = { code: "PLAN_CHANGED" };

beforeEach(async () => { await db.exec("TRUNCATE cases, idempotency_keys CASCADE"); });
after(() => db.close());

async function ready() {
  const { id } = await service.create(people, keyed());
  await service.discover(id, options);
  assert.ok(await new Worker(pool, { mode: "simulated" }).tick());
  const view = caseViewSchema.parse(await service.get(id));
  assert.equal(view.status, "awaiting_approval");
  assert.deepEqual(view.blockers, []);
  assert.equal(view.identities.length, 6);
  assert.equal(view.items.length, 9);
  return view;
}

async function drain(worker: Worker) {
  for (let count = 0; count < 30; count++) if (!await worker.tick()) return;
  assert.fail("Worker did not become idle");
}

test("create and approve replay the original responses and reject a changed body", async () => {
  const create = keyed(), approve = keyed();
  await assert.rejects(service.create(people, options), invalidInput);
  const draft = caseViewSchema.parse(await service.create(people, create));
  const { id } = draft;
  assert.equal(draft.status, "draft");
  assert.equal(caseSummarySchema.parse((await service.list())[0]).lastCheckedAt, null);
  await assert.rejects(service.createPlan(id, [], options), invalidState);
  await assert.rejects(service.verify(id, options), invalidState);
  await assert.rejects(service.resume(id, "clerk", options), invalidState);
  assert.equal((await service.discover(id, options)).status, "discovering");
  await assert.rejects(service.discover(id, options), invalidState);
  assert.deepEqual(await service.create(people, create), draft);
  await assert.rejects(service.create({ ...people, leaver: { ...people.leaver, name: "Different" } }, create), invalidInput);
  assert.equal((await service.list()).length, 1);
  const worker = new Worker(pool, { mode: "simulated" });
  assert.ok(await worker.tick());
  const planned = caseViewSchema.parse(await service.createPlan(id, [], options));
  assert.equal(planned.status, "awaiting_approval");
  const { plan } = planned;
  assert.ok(plan);
  assert.equal(plan.approvedAt, null);
  assert.equal(planned.steps.length, 7);
  assert.ok(planned.items.every(item => item.result === null));
  assert.equal(await worker.tick(), false);
  await assert.rejects(service.approvePlan(plan.id, plan.hash, options), invalidInput);
  const running = caseViewSchema.parse(await service.approvePlan(plan.id, plan.hash, approve));
  assert.equal(running.status, "running");
  assert.equal(running.plan?.approvedBy, actor.email);
  assert.ok(running.plan?.approvedAt);
  await assert.rejects(service.approvePlan(plan.id, "different", approve), invalidInput);
  await assert.rejects(service.approvePlan(plan.id, plan.hash, keyed()), invalidState);
  await assert.rejects(service.discover(id, options), invalidState);
  await assert.rejects(service.createPlan(id, [], options), invalidState);
  await assert.rejects(service.skip(running.steps[0]!.id, options), invalidState);
  await drain(worker);
  assert.deepEqual(await service.approvePlan(plan.id, plan.hash, approve), running);
  const report = reportSchema.parse(await service.report(id));
  assert.equal(report.caseId, id);
  assert.equal(report.status, "complete_with_gaps");
  assert.equal(report.scope, SCOPE_NOTE);
  assert.equal(report.approvedBy, actor.email);
  assert.equal(report.approvedAt, running.plan?.approvedAt);
  assert.deepEqual(report.counts, { closed: 7, still_open: 1, unknown: 1 });
  const summary = caseSummarySchema.parse((await service.list())[0]);
  assert.equal(summary.openGaps, 2);
  assert.equal(summary.lastCheckedAt, report.items.map(item => item.result!.checkedAt).sort().at(-1));

  // An external change is reflected in the newest report without repeating any writes.
  await db.exec("UPDATE simulator_worlds SET world = world #- '{keys,101}'");
  assert.equal((await service.verify(id, options)).status, "verifying");
  await assert.rejects(service.verify(id, options), invalidState);
  await drain(worker);
  const latest = reportSchema.parse(await service.report(id));
  assert.deepEqual(latest.counts, { closed: 8, still_open: 0, unknown: 1 });
  assert.equal((await service.list())[0]?.openGaps, 1);
  assert.deepEqual((await db.query("SELECT jsonb_array_length(world->'writes') AS writes FROM simulator_worlds")).rows,
    [{ writes: 7 }]);
});

test("AS1 loses closure when the private project becomes shared after removal", async () => {
  const { id, items } = await ready();
  const keys = items.filter(item => item.kind === "deploy_key").map(item => item.id);
  const plan = (await service.createPlan(id, keys, options)).plan!;
  await service.approvePlan(plan.id, plan.hash, keyed());
  const worker = new Worker(pool, { mode: "simulated" });
  await drain(worker);
  const before = await service.report(id);
  assert.equal(before.status, "complete");
  assert.equal(before.items.find(item => item.actionId === "AS1")?.result?.verdict, "closed");
  await db.query("UPDATE simulator_worlds SET world=jsonb_set(world, '{project,private}', 'false') WHERE case_id=$1", [id]);
  await service.verify(id, options);
  await drain(worker);
  const report = await service.report(id);
  assert.equal(report.status, "complete_with_gaps");
  assert.equal(report.items.find(item => item.actionId === "AS1")?.result?.verdict, "unknown");
  assert.deepEqual(report.counts, { closed: 8, still_open: 0, unknown: 1 });
  assert.match(report.scope, /one private Asana project/);
  assert.match(report.scope, /workspace membership and access as a task collaborator are not checked/);
});

test("simulation is read-only, bound to discovery and required before approval of older plans", async () => {
  const { id } = await ready();
  const first = (await service.createPlan(id, [], options)).plan!;
  assert.equal(first.stale, false);
  assert.equal(first.simulation?.planHash, first.hash);
  assert.equal((await db.query("SELECT * FROM attempts")).rows.length, 0);
  assert.deepEqual((await db.query("SELECT world->'writes' AS writes FROM simulator_worlds")).rows, [{ writes: [] }]);
  await db.exec("UPDATE snapshots SET response_hash='changed'");
  assert.equal((await service.get(id)).plan?.stale, true);
  await assert.rejects(service.approvePlan(first.id, first.hash, keyed()), changed);
  const next = (await service.createPlan(id, [], options)).plan!;
  assert.notEqual(next.simulation?.snapshot, first.simulation?.snapshot);
  await db.query("UPDATE plans SET simulation=NULL WHERE id=$1", [next.id]);
  assert.equal((await service.get(id)).plan?.stale, true);
  await assert.rejects(service.approvePlan(next.id, next.hash, keyed()), changed);
  const refreshed = (await service.createPlan(id, [], options)).plan!;
  await db.query("UPDATE plans SET simulation=jsonb_set(simulation,'{gaps}', '[]') WHERE id=$1", [refreshed.id]);
  assert.equal((await service.get(id)).plan?.stale, true);
  await assert.rejects(service.approvePlan(refreshed.id, refreshed.hash, keyed()), changed);
  const final = (await service.createPlan(id, [], options)).plan!;
  const approved = await service.approvePlan(final.id, final.hash, keyed());
  assert.deepEqual(approved.plan?.simulation, final.simulation);
});

test("only the current plan and matching hash can be approved", async () => {
  const { id, items } = await ready();
  const keys = items.filter(item => item.kind === "deploy_key").map(item => item.id);
  await assert.rejects(service.createPlan(id, ["101"], options), invalidInput);
  const first = (await service.createPlan(id, [], options)).plan!;
  const second = (await service.createPlan(id, keys, options)).plan!;
  assert.equal(second.version, first.version + 1);
  assert.notEqual(second.hash, first.hash);
  await assert.rejects(service.approvePlan(first.id, first.hash, keyed()), changed);
  await assert.rejects(service.approvePlan(second.id, first.hash, keyed()), changed);
  const worker = new Worker(pool, { mode: "simulated" });
  assert.equal(await worker.tick(), false);
  const running = await service.approvePlan(second.id, second.hash, keyed());
  assert.equal(running.steps.length, 9);
  await drain(worker);
  const result = caseViewSchema.parse(await service.get(id));
  assert.equal(result.status, "complete");
  assert.ok(result.steps.every(step => step.state === "done" && step.attempts === 1));
  assert.deepEqual((await service.report(id)).counts, { closed: 9, still_open: 0, unknown: 0 });
  assert.equal((await service.verify(id, options)).status, "verifying");
  await drain(worker);
  assert.equal((await service.get(id)).status, "complete");
});

test("failed rediscovery clears the old plan and blocks planning until a successful retry", async () => {
  const { id } = await ready();
  const plan = (await service.createPlan(id, [], options)).plan!;
  const pending = await service.discover(id, options);
  assert.equal(pending.plan, null);
  assert.deepEqual(pending.steps, []);
  await db.exec("UPDATE simulator_worlds SET world='{}'");
  const worker = new Worker(pool, { mode: "simulated" });
  assert.ok(await worker.tick());
  const blocked = await service.get(id);
  assert.equal(blocked.status, "awaiting_approval");
  assert.match(blocked.blockers.join(" "), /discovery failed/i);
  await assert.rejects(service.createPlan(id, [], options), { code: "PLAN_BLOCKED" });
  await assert.rejects(service.approvePlan(plan.id, plan.hash, keyed()), changed);
  await db.exec("DELETE FROM simulator_worlds");
  await service.discover(id, options);
  assert.ok(await worker.tick());
  assert.deepEqual((await service.get(id)).blockers, []);
  assert.ok((await service.createPlan(id, [], options)).plan!.version > plan.version);
});

for (const action of ["resume", "skip"] as const) {
  test(action + " handles the last paused step after independent services finish", async () => {
    const { id, items } = await ready();
    const keys = items.filter(item => item.kind === "deploy_key").map(item => item.id);
    const plan = (await service.createPlan(id, keys, options)).plan!;
    await service.approvePlan(plan.id, plan.hash, keyed());
    const worker = new Worker(pool, {
      mode: "simulated", fault: { name: "expired_login", actionId: "CL1" }, retry: { delayMs: () => 0 },
    });
    await drain(worker);
    const paused = await service.get(id);
    assert.equal(paused.status, "paused");
    assert.equal(paused.steps.filter(step => step.state === "done").length, 8);
    const step = paused.steps.find(s => s.state === "paused")!;
    assert.equal(step.provider, "clerk");
    assert.equal(step.reason, "reconnect");
    if (action === "resume") {
      await db.exec("UPDATE steps SET attempts=4, check_failures=3 WHERE state='paused'");
      const resumed = await service.resume(id, "clerk", options);
      assert.equal(resumed.status, "running");
      const retry = resumed.steps.find(s => s.id === step.id)!;
      assert.equal(retry.state, "needs_check");
      assert.equal(retry.reason, null);
      assert.equal(retry.attempts, 0);
      assert.deepEqual((await db.query("SELECT check_failures FROM steps WHERE action_id='CL1'")).rows,
        [{ check_failures: 0 }]);
      await drain(worker);
      assert.equal((await service.get(id)).status, "complete");
    } else {
      const skipped = await service.skip(step.id, options);
      assert.equal(skipped.status, "verifying");
      const failed = skipped.steps.find(s => s.id === step.id)!;
      assert.equal(failed.state, "failed");
      assert.equal(failed.reason, "skipped");
      await drain(worker);
      assert.deepEqual((await service.report(id)).counts, { closed: 8, still_open: 1, unknown: 0 });
    }
  });
}

test("missing records return NOT_FOUND", async () => {
  for (const id of ["not-a-uuid", randomUUID()]) {
    await assert.rejects(service.get(id), { code: "NOT_FOUND" });
    await assert.rejects(service.report(id), { code: "NOT_FOUND" });
    await assert.rejects(service.skip(id, options), { code: "NOT_FOUND" });
    await assert.rejects(service.approvePlan(id, "hash", keyed()), { code: "NOT_FOUND" });
  }
});
