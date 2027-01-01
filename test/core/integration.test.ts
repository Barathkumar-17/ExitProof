import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { AppError, caseViewSchema } from "../../src/core/api";
import { PostgresStore } from "../../src/db/store";
import { StepExecutor } from "../../src/execution/executor";
import { Worker } from "../../src/execution/worker";
import { createAdaptersFromRouter } from "../../src/providers";
import { getAllowedRoute } from "../../src/router";
import { DatabaseCaseService } from "../../src/services/database-service";
import { createApi } from "../../src/web/api";
import { createFakeRouter } from "./fake-router";
import { createTestDb } from "./test-db";

let system: Awaited<ReturnType<typeof createTestDb>>;
before(async () => { system = await createTestDb(); });
beforeEach(async () => { await system.db.exec("TRUNCATE cases, idempotency_keys CASCADE"); });
after(() => system.db.close());

const actor = { email: "admin@example.com" };
const options = { actor };
const person = (name: string) => ({ name, email: name + "@example.com", githubUsername: name + "-gh" });
const request = (planHash: string) => new Request("http://localhost/approve", {
  method: "POST", headers: { "Idempotency-Key": randomUUID() }, body: JSON.stringify({ planHash }),
});

async function discover(fake = createFakeRouter()) {
  const service = new DatabaseCaseService(system.pool);
  const worker = new Worker(system.pool, {
    mode: "simulated", retry: { delayMs: () => 0 },
  }, async () => {
    const { github, clerk, asana } = createAdaptersFromRouter(fake.router, fake.env);
    assert.ok(github && clerk && asana);
    return { github, clerk, asana };
  });
  const { id } = await service.create({ leaver: person("leaver"), successor: person("successor") },
    { actor, idempotencyKey: randomUUID() });
  await service.discover(id, options);
  assert.ok(await worker.tick());
  const discovered = await service.get(id);
  const writes = () => fake.calls.filter(route => getAllowedRoute(route)?.write);
  return { fake, service, worker, id, discovered, writes };
}

for (const [reason, connection] of [
  ["an active workspace admin who does not own the project", { ownerGid: "u_leaver", workspaceAdmin: true }],
  ["an inactive project owner", { active: false }],
] as const) {
  test(`Asana blocks the whole plan for ${reason}`, async () => {
    const { service, worker, id, discovered, writes } = await discover(createFakeRouter(connection));
    assert.equal(discovered.status, "awaiting_approval");
    assert.ok(discovered.blockers.includes("asana: connect an active project owner."));
    await assert.rejects(service.createPlan(id, [], options), { code: "PLAN_BLOCKED" });
    assert.equal((await service.get(id)).plan, null);
    assert.equal(await worker.tick(), false);
    assert.deepEqual(writes(), []);
  });
}

async function setup() {
  const { fake, service, worker, id, discovered, writes } = await discover();
  assert.deepEqual(discovered.blockers, []);
  const keys = discovered.items.filter(item => item.kind === "deploy_key");
  assert.equal(keys.length, 1);
  const view = await service.createPlan(id, keys.map(item => item.id), options);
  const plan = view.plan;
  assert.ok(plan);
  assert.deepEqual(view.steps.map(step => step.actionId).sort(), ["AS1", "AS2", "CL1", "GH1", "GH3", "GH4"]);

  const denied = createApi({ service: () => service, authenticate: async () => {
    throw new AppError("FORBIDDEN", "Not an admin");
  } });
  assert.equal((await denied.approve(request(plan.hash), plan.id)).status, 403);
  const api = createApi({ service: () => service, authenticate: async () => actor });
  assert.equal((await api.approve(request("stale"), plan.id)).status, 409);
  assert.equal(await worker.tick(), false);
  assert.deepEqual(writes(), []);
  const approved = await api.approve(request(plan.hash), plan.id);
  assert.equal(approved.status, 202);
  assert.equal(caseViewSchema.parse(await approved.json()).status, "running");
  async function drain() {
    for (let i = 0; i < 30; i++) {
      // A project can become visible to others after removal. Advance any deferred verification reads.
      await system.db.query(`UPDATE jobs SET next_run_at=now() WHERE case_id=$1
        AND kind='verify' AND state='pending' AND next_run_at>now()`, [id]);
      if (!await worker.tick()) return service.get(id);
    }
    assert.fail("Worker did not become idle");
  }
  return { ...fake, id, service, drain, writes };
}

test("all three adapters run approved work and verify all six actions through a fake router", async () => {
  const { id, service, drain, writes, project, calls, memberships } = await setup();
  const result = await drain();
  assert.equal(result.status, "complete");
  assert.equal(result.items.find(i => i.actionId === "AS1")?.result?.verdict, "closed");
  assert.deepEqual(project.members, [{ gid: "u_successor" }]);
  assert.ok(memberships.some(m => m.user.gid === "u_leaver" && m.is_active));
  assert.ok(calls.lastIndexOf("asana.project.get") > calls.indexOf("asana.project.remove"));
  assert.ok(calls.lastIndexOf("github.member.list") > calls.indexOf("github.member.remove"));
  assert.ok(calls.lastIndexOf("github.invitation.list") > calls.indexOf("github.member.remove"));
  assert.ok(calls.lastIndexOf("github.key.list") > calls.indexOf("github.key.delete"));
  assert.ok(!calls.includes("github.key.get"));
  assert.deepEqual((await service.report(id)).counts, { closed: 6, still_open: 0, unknown: 0 });
  const sent = writes();
  assert.deepEqual([...sent].sort(), [
    "asana.project.remove", "asana.task.update", "clerk.user.ban", "github.issue.assign",
    "github.issue.unassign", "github.key.delete", "github.member.remove",
  ]);
  assert.ok(sent.indexOf("github.issue.assign") < sent.indexOf("github.issue.unassign"));
  await service.verify(id, options);
  assert.equal((await drain()).status, "complete");
  assert.deepEqual(writes(), sent);
});

test("a crash after deleting a key recovers from list evidence without a second delete", async () => {
  const { router, env, failures, calls, drain, writes } = await setup();
  const { github } = createAdaptersFromRouter(router, env);
  assert.ok(github);
  failures.set("github.key.get", 502);
  await system.db.exec("UPDATE steps SET next_run_at=now()-interval '1 minute' WHERE action_id='GH3'");
  const store = new PostgresStore(system.pool);
  const step = await store.claimStep();
  assert.ok(step && step.target.actionId === "GH3");
  const executor = new StepExecutor(github, github, {
    beginAttempt: claim => store.beginAttempt(claim),
    async move(_claim, state) {
      assert.equal(state, "done");
      throw new Error("crash before saving the successful delete");
    },
  }, { delayMs: () => 0 });
  await assert.rejects(executor.handle(step), /crash before saving/);
  assert.deepEqual(writes(), ["github.key.delete"]);
  await system.db.query("UPDATE steps SET lease_until=now()-interval '1 second' WHERE id=$1", [step.id]);
  const result = await drain();
  assert.equal(result.status, "complete");
  assert.equal(result.items.find(i => i.actionId === "GH3")?.result?.verdict, "closed");
  assert.equal(writes().filter(name => name === "github.key.delete").length, 1);
  assert.ok(!calls.includes("github.key.get"));
  const afterDelete = calls.slice(calls.indexOf("github.key.delete") + 1);
  assert.equal(afterDelete.filter(name => name === "github.key.list").length, 2);
});

for (const change of ["private_to_team", "public_to_workspace", "failed read"] as const) {
  test(`AS1 loses its closed verdict on recheck after ${change}`, async () => {
    const { id, service, drain, writes, project, projectRead, failures } = await setup();
    assert.equal((await drain()).status, "complete");
    assert.deepEqual(project.members, [{ gid: "u_successor" }]);
    const sent = writes();
    if (change === "failed read") failures.set(projectRead.name, 503);
    else project.privacy_setting = change;
    await service.verify(id, options);
    const result = await drain();
    assert.equal(result.status, "complete_with_gaps");
    const verdict = result.items.find(i => i.actionId === "AS1")?.result?.verdict;
    if (change === "failed read") assert.equal(verdict, "unknown");
    else assert.ok(verdict === "unknown" || verdict === "still_open");
    assert.deepEqual(writes(), sent);
  });
}

test("two pauses are independent, resume targets one service and skip still verifies", async () => {
  const { id, service, drain, failures, writes } = await setup();
  failures.set("github.member.remove", 401);
  failures.set("clerk.user.ban", 403);
  const paused = await drain();
  assert.equal(paused.status, "paused");
  assert.equal(paused.steps.find(s => s.actionId === "GH1")?.reason, "reconnect");
  const clerk = paused.steps.find(s => s.actionId === "CL1")!;
  assert.equal(clerk.reason, "permission");
  assert.equal(paused.steps.find(s => s.actionId === "GH4")?.state, "pending");
  assert.equal(paused.steps.filter(s => s.provider === "asana" && s.state === "done").length, 2);
  failures.delete("github.member.remove");
  const resumed = await service.resume(id, "github", options);
  assert.equal(resumed.steps.find(s => s.actionId === "GH1")?.state, "needs_check");
  assert.equal(resumed.steps.find(s => s.id === clerk.id)?.state, "paused");
  const remaining = await drain();
  assert.equal(remaining.status, "paused");
  assert.equal(remaining.steps.filter(s => s.state === "done").length, 5);
  assert.equal((await service.skip(clerk.id, options)).status, "verifying");
  const final = await drain();
  assert.equal(final.status, "complete_with_gaps");
  assert.equal(final.items.find(i => i.actionId === "CL1")?.result?.verdict, "still_open");
  assert.equal(writes().filter(name => name === "clerk.user.ban").length, 1);
});

test("a permanent removal failure allows handover and independent services to finish", async () => {
  const { failures, drain, id, service, project } = await setup();
  failures.set("asana.project.remove", 400);
  const result = await drain();
  assert.ok(project.members.some(member => member.gid === "u_leaver"));
  assert.equal(result.status, "complete_with_gaps");
  assert.equal(result.steps.find(s => s.actionId === "AS1")?.state, "failed");
  assert.equal(result.steps.find(s => s.actionId === "AS2")?.state, "done");
  assert.equal(result.items.find(i => i.actionId === "AS1")?.result?.verdict, "still_open");
  assert.deepEqual((await service.report(id)).counts, { closed: 5, still_open: 1, unknown: 0 });
});

test("an unreadable GitHub handover still removes access and never finishes as fully complete", async () => {
  const fake = createFakeRouter();
  fake.failures.set("github.issue.list", 502);
  const { service, id, discovered } = await discover(fake);
  assert.deepEqual(discovered.blockers, []);
  const key = discovered.items.find(item => item.kind === "deploy_key")!;
  const view = await service.createPlan(id, [key.id], options);
  assert.ok(view.plan);
  assert.deepEqual(view.steps.map(step => step.actionId).sort(), ["AS1", "AS2", "CL1", "GH1", "GH3"]);
  await service.approvePlan(view.plan.id, view.plan.hash, { actor, idempotencyKey: randomUUID() });
  const worker = new Worker(system.pool, { mode: "simulated", retry: { delayMs: () => 0 } }, async () => {
    const { github, clerk, asana } = createAdaptersFromRouter(fake.router, fake.env);
    return { github: github!, clerk: clerk!, asana: asana! };
  });
  for (let i = 0; i < 30; i++) {
    await system.db.query("UPDATE jobs SET next_run_at=now() WHERE case_id=$1 AND state='pending'", [id]);
    if (!await worker.tick()) break;
  }
  const result = await service.get(id);
  assert.equal(result.status, "complete_with_gaps");
  assert.equal(result.items.find(item => item.label.includes("not checked"))?.result?.verdict, "unknown");
  assert.equal(result.items.find(item => item.actionId === "GH1")?.result?.verdict, "closed");
});
