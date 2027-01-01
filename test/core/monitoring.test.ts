import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { randomUUID } from "node:crypto";
import { DatabaseCaseService } from "../../src/services/database-service";
import { Worker } from "../../src/execution/worker";
import { monitoring, schedule, utcDay, dailyBudget } from "../../src/services/monitoring";
import { checkDue } from "../../src/execution/monitor";
import { budgetedReads } from "../../src/providers/monitor";
import { createTestDb } from "./test-db";

const { db, pool } = await createTestDb();
after(() => db.close());
beforeEach(() => db.exec("TRUNCATE cases, monitor_usage, monitor_cooldowns, idempotency_keys CASCADE").then(() => {}));
const actor = { email: "admin@example.com" };
const opts = () => ({ actor, idempotencyKey: randomUUID() });
const service = new DatabaseCaseService(pool);
const person = (name: string) => ({ name, email: name + "@example.com", githubUsername: name + "-gh" });
const worker = () => new Worker(pool, { mode: "simulated" });
async function setup() {
  const { id } = await service.create({ leaver: person("leaver"), successor: person("successor") }, opts());
  await service.discover(id, opts());
  await worker().tick();
  const view = await service.get(id);
  const key = view.items.find(i => i.label.includes("old-laptop"))!;
  const plan = (await service.createPlan(id, [key.id], opts())).plan!;
  await service.approvePlan(plan.id, plan.hash, opts());
  for (let i = 0; i < 20 && await worker().tick(); i++) { /* drain */ }
  const due = () => db.query("UPDATE monitor_checks SET due=now()-interval '1 minute' WHERE resource_id=$1", [key.id]);
  const count = await db.query<{ n: number; spread: number }>("SELECT count(*)::int AS n,count(distinct due)::int AS spread FROM monitor_checks");
  assert.equal(count.rows[0]?.n, 8);
  assert.ok(Number(count.rows[0]?.spread) > 1);
  return { id, key, due };
}

test("a returned key updates the report and alerts once without removing access", async () => {
  const { id, key, due } = await setup();
  await db.exec(`UPDATE simulator_worlds SET world=jsonb_set(world,'{keys,101}',
    '{"title":"returned","addedBy":"leaver-gh","lastUsedAt":null}')`);
  await due();
  const worked = await Promise.all([worker().tick(), worker().tick()]);
  assert.equal(worked.filter(Boolean).length, 1);
  const state = await monitoring(pool);
  assert.equal(state.used, 1);
  assert.equal(state.items[0]?.alerts[0]?.status, "returned");
  assert.equal((await service.report(id)).items.find(i => i.id === key.id)?.result?.verdict, "still_open");
  assert.equal((await db.query<{ intact: boolean }>("SELECT world->'keys' ? '101' AS intact FROM simulator_worlds")).rows[0]?.intact, true);
  await due();
  await checkDue(pool, "simulated", { async observe() { throw new Error("unavailable"); } });
  assert.equal((await monitoring(pool)).items[0]?.alerts[0]?.status, "unknown");
  assert.equal((await service.report(id)).items.find(i => i.id === key.id)?.result?.verdict, "unknown");
});

test("pause, budget, claim recovery and rate limit cooldown persist across workers", async () => {
  const { id, key, due } = await setup();
  await schedule(pool, { caseId: id, paused: true, minutes: 15 }, actor.email);
  await due();
  assert.equal(await worker().tick(), false);
  assert.equal((await monitoring(pool)).items[0]?.next, null);
  await schedule(pool, { caseId: id, paused: false, minutes: 15 }, actor.email);
  await due();
  await db.query(`INSERT INTO monitor_usage(day,used) VALUES (${utcDay},$1)`, [dailyBudget]);
  assert.equal(await worker().tick(), false);
  await db.exec("UPDATE monitor_usage SET day=day-1");
  await db.query("UPDATE monitor_checks SET lease=$1,expires=now()-interval '1 second' WHERE resource_id=$2", [randomUUID(), key.id]);
  assert.equal(await checkDue(pool, "simulated", {
    async observe() { return { kind: "inconclusive", reason: "rate_limited", afterMs: 3600000 }; },
  }), true);
  const result = await monitoring(pool);
  assert.equal(result.used, 1);
  assert.equal(result.items[0]?.alerts[0]?.status, "unknown");
  await due();
  assert.equal(await worker().tick(), false);
});

test("live monitor boundary blocks writes and charges each provider page before sending", async () => {
  let count = 0;
  const wrapped = budgetedReads({ async call<T>() {
    assert.equal(count, 1);
    return { status: 429, data: null as T, afterMs: 90000 };
  } }, async () => { count++; }, delay => assert.equal(delay, 90000));
  await assert.rejects(wrapped.call({ route: "github.key.delete" }));
  await wrapped.call({ route: "github.key.list" });
  assert.equal(count, 1);
});
