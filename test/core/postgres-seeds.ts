import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { Pool, type QueryResult } from "pg";
import { z } from "zod";
import { migrate } from "../../src/db/migrate";
import { PostgresStore, StaleLease } from "../../src/db/store";
import { Worker } from "../../src/execution/worker";
import { DatabaseCaseService } from "../../src/services/database-service";
import { sampleCase } from "../../src/services/fixture-service";
import { createWorld, type World } from "../../src/simulator";
import { crashWorker } from "./crash-worker";

const faults = ["lost_response", "rate_limit", "timeout_before", "expired_login", "stale_read"] as const;
const actor = { email: "admin@example.com" };
const { leaver, successor } = sampleCase();

function generator(seed: number) {
  let state = seed;
  return (size: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor(state * size / 4294967296);
  };
}

async function scenario(db: Pool, seed: number) {
  const draw = generator(seed);
  const service = new DatabaseCaseService(db);
  const { id } = await service.create({ leaver, successor }, { actor, idempotencyKey: "create-" + seed });
  const world = async () => (await db.query<{ world: World }>(
    "SELECT world FROM simulator_worlds WHERE case_id=$1", [id])).rows[0]!.world;
  await service.discover(id, { actor });
  const discovery = new Worker(db, { mode: "simulated" });
  assert.ok(await discovery.tick());
  const discovered = await service.get(id);
  const key = discovered.items.find(item => item.kind === "deploy_key" && item.ownership === "leaver")!;
  const { plan } = await service.createPlan(id, [key.id], { actor });
  assert.ok(plan);
  assert.equal(await discovery.tick(), false);
  assert.deepEqual((await world()).writes, []);
  const view = await service.approvePlan(plan.id, plan.hash, { actor, idempotencyKey: "approve-" + seed });
  const access = ["AS1", "CL1", "GH1", "GH3"] as const;
  const crash = access[(seed + draw(access.length)) % access.length]!;
  const actionId = access.filter(a => a !== crash)[draw(3)]!;
  const name = faults[(seed - 1) % faults.length]!;
  // Use labels, not random database UUIDs, to reproduce the same ordering.
  const order = [...view.steps].sort((a, b) => a.label.localeCompare(b.label)).map(step => step.id);
  for (let i = order.length - 1; i > 0; --i) {
    const j = draw(i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const crashStep = view.steps.find(s => s.actionId === crash)!;
  await db.query(`UPDATE steps SET next_run_at = CASE WHEN id=$1 THEN now()-interval '1 hour'
    ELSE now()-interval '1 minute' + array_position($2::uuid[],id)*interval '1 second' END
    WHERE plan_id=$3`, [crashStep.id, order, plan.id]);
  await crashWorker(db, crash);
  assert.deepEqual((await world()).writes, [crash]);

  // Hold the crashed lease until another worker has lost a different claim.
  const store = new PostgresStore(db);
  const lost = await store.claimStep();
  assert.ok(lost && lost.id !== crashStep.id);
  const expire = async (stepId: string) => {
    const result = await db.query("UPDATE steps SET lease_until=now()-interval '1 second' WHERE id=$1 AND lease_until IS NOT NULL", [stepId]);
    assert.equal(result.rowCount, 1);
  };
  await expire(lost.id);
  await assert.rejects(store.beginAttempt(lost), StaleLease);
  await expire(crashStep.id);
  assert.deepEqual((await world()).writes, [crash]);

  // A database error during beginAttempt must roll back the counter and the attempt row.
  await db.query(`CREATE TRIGGER seed_abort AFTER INSERT ON attempts
    FOR EACH ROW EXECUTE FUNCTION fail_attempt()`);
  const worker = new Worker(db, { mode: "simulated", fault: { actionId, name }, retry: { delayMs: () => 0 } });
  let failed = 0, pauses = 0, rechecks = 0;
  for (let i = 0; i < 48; i++) {
    const due = await db.query(`UPDATE jobs SET next_run_at=now() WHERE case_id=$1
      AND kind='verify' AND state='pending' AND next_run_at>now()`, [id]);
    rechecks += due.rowCount ?? 0;
    try {
      if (await worker.tick()) continue;
    } catch (error) {
      if (!(error instanceof Error && error.message === "seed rollback")) throw error;
      failed++;
      await db.query("DROP TRIGGER seed_abort ON attempts");
      const locked: QueryResult<{ id: string; attempts: number }> = await db.query(
        "SELECT id,attempts FROM steps WHERE plan_id=$1 AND lease_until IS NOT NULL AND lease_until>now()", [plan.id]);
      assert.equal(locked.rowCount, 1);
      assert.equal(locked.rows[0]!.attempts, 0);
      assert.deepEqual((await world()).writes, [crash]);
      await expire(locked.rows[0]!.id);
      continue;
    }
    const state = await service.get(id);
    if (state.status !== "paused") break;
    const paused = state.steps.find(step => step.state === "paused")!;
    assert.equal(paused.actionId, actionId);
    assert.equal(paused.reason, "reconnect");
    pauses++;
    await service.resume(id, paused.provider, { actor });
  }
  assert.equal(failed, 1);
  assert.equal(pauses, Number(name === "expired_login"));
  assert.equal(rechecks, Number(name === "stale_read"));
  const attempts = await db.query<{ action_id: string; outcome: string | null }>(
    `SELECT s.action_id,a.outcome FROM steps s JOIN attempts a ON s.id=a.step_id
     WHERE s.plan_id=$1 ORDER BY a.number`, [plan.id]);
  const outcomes = (action: string) => attempts.rows.filter(r => r.action_id === action).map(r => r.outcome);
  assert.deepEqual(outcomes(crash), [null]);
  assert.deepEqual(outcomes(actionId), {
    lost_response: ["uncertain"], rate_limit: ["retry_later", "accepted"], timeout_before: ["uncertain", "accepted"],
    expired_login: ["accepted"], stale_read: ["accepted"],
  }[name]);
  const final = await world();
  for (const [access, work] of [["GH1", "GH4"], ["GH3", "GH4"], ["AS1", "AS2"]] as const) {
    assert.ok(final.writes.indexOf(access) < final.writes.indexOf(work));
  }
  const expected = createWorld();
  expected.member = false;
  expected.project.members = ["as-successor"];
  expected.banned = true;
  delete expected.keys["101"];
  for (const task of Object.values(expected.tasks)) task.assignee = "as-successor";
  for (const issue of Object.values(expected.issues)) issue.assignee = "successor-gh";
  expected.writes = ["AS1", "AS2", "AS2", "CL1", "GH1", "GH3", "GH4", "GH4"];
  assert.deepEqual({ ...final, writes: [...final.writes].sort() }, expected);
  assert.ok((await service.get(id)).steps.every(s => s.state === "done"));
  const report = await service.report(id);
  assert.equal(report.status, "complete_with_gaps");
  assert.deepEqual(report.counts, { closed: 8, still_open: 0, unknown: 1 });
  for (const item of report.items) {
    assert.equal(item.result?.verdict, item.ownership === "unknown" ? "unknown" : "closed");
  }
  console.log(`seed ${seed}: crash ${crash}, ${name} ${actionId}, lost lease and database rollback passed`);
}

function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8", timeout: 120_000 }).trim();
}

async function run() {
  const start = performance.now();
  const seeds = process.argv[2] === undefined ? Array.from({ length: 12 }, (_, i) => i + 1)
    : [z.coerce.number().int().positive().max(4294967295).parse(process.argv[2])];
  // No external database URL, bind mount, persistent data or real credentials.
  const container = z.string().regex(/^[a-f0-9]{64}$/).parse(docker("run", "-d", "--rm",
    "--publish", "127.0.0.1::5432", "--env", "POSTGRES_HOST_AUTH_METHOD=trust", "postgres:17"));
  try {
    const port = z.coerce.number().int().positive().parse(docker("port", container, "5432/tcp").split(":")[1]);
    for (let i = 0; ; i++) {
      if (i === 60) throw new Error("Temporary PostgreSQL did not start");
      try { docker("exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"); break; }
      catch { await wait(250); }
    }
    const db = new Pool({ host: "127.0.0.1", port, user: "postgres", database: "postgres", ssl: false, max: 3 });
    try {
      await migrate(db);
      await migrate(db);
      await db.query(`CREATE FUNCTION fail_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'seed rollback'; END; $$`);
      for (const seed of seeds) {
        try { await scenario(db, seed); }
        catch (error) {
          console.error(`Replay: node --import tsx test/core/postgres-seeds.ts ${seed}`);
          throw error;
        }
      }
    } finally { await db.end(); }
  } finally { docker("rm", "-f", container); }
  console.log(`PostgreSQL 17: ${seeds.length}/${seeds.length} seeds passed in ${Math.round(performance.now() - start)} ms`);
}

await run();
