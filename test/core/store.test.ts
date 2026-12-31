import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrate } from "../../src/db/migrate";
import type { Database } from "../../src/db/pool";
import { PostgresStore, StaleLease } from "../../src/db/store";
import { StepExecutor } from "../../src/execution/executor";
import type { WriteOutcome } from "../../src/core/contracts";

const db = new PGlite();
let connections = 0;
const pool: Database = {
  async connect() {
    connections++;
    return {
      async query(sql, params) {
        if (params) return db.query<Record<string, unknown>>(sql, params);
        const results = await db.exec(sql);
        return { rows: results.at(-1)?.rows ?? [] };
      },
      release() { connections--; },
    };
  },
};
const store = new PostgresStore(pool);
const id = randomUUID();
const second = randomUUID();
const target = JSON.stringify({ actionId: "GH1", params: { org: "demo", username: "leaver" } });

before(async () => { await migrate(pool); });
after(async () => {
  await db.close();
  assert.equal(connections, 0);
});
beforeEach(async () => {
  await db.exec(`
    TRUNCATE cases CASCADE;
    INSERT INTO cases(id, leaver, successor, created_by, status)
      VALUES ('${id}', '{}', '{}', 'test', 'running');
    INSERT INTO plans(id, case_id, version, plan_hash, approved_at)
      VALUES ('${id}', '${id}', 1, 'hash', now());
    INSERT INTO resources VALUES ('${id}', '${id}', 'github', 'membership', 'x', '{}');
    INSERT INTO steps(id, plan_id, resource_id, action_id, position, target_state)
      VALUES ('${id}', '${id}', '${id}', 'GH1', 1, '${target}');
    INSERT INTO jobs(id, case_id, kind) VALUES ('${id}', '${id}', 'discover');
  `);
});

async function rows(sql: string) {
  return (await db.query(sql)).rows;
}

async function claim() {
  const step = await store.claimStep();
  assert.ok(step);
  return step;
}

test("a claim cannot record work for another case or target", async () => {
  const step = await claim();
  for (const altered of [
    { ...step, caseId: second },
    { ...step, target: { actionId: "GH1" as const, params: { org: "other", username: "leaver" } } },
  ]) {
    await assert.rejects(store.beginAttempt(altered), StaleLease);
    await assert.rejects(store.move(altered, "done"), StaleLease);
  }
  assert.deepEqual(await rows("SELECT state, attempts FROM steps"), [{ state: "running", attempts: 0 }]);
  assert.deepEqual(await rows("SELECT type FROM events"), [{ type: "step.claimed" }]);
});

test("step claims and their events use the case linked by the plan", async () => {
  const planId = randomUUID();
  await db.exec(`
    UPDATE plans SET superseded_at = now();
    INSERT INTO plans(id, case_id, version, plan_hash, approved_at)
      VALUES ('${planId}', '${id}', 2, 'new-hash', now());
    UPDATE steps SET plan_id = '${planId}', id = '${second}';
  `);
  const step = await claim();
  assert.equal(step.id, second);
  assert.equal(step.caseId, id);
  assert.deepEqual(await rows("SELECT case_id, details->>'stepId' AS step FROM events WHERE type='step.claimed'"),
    [{ case_id: id, step: second }]);
});

test("migration preserves data on repeat, only approved current plans can write", async () => {
  await migrate(pool);
  await db.exec("UPDATE plans SET approved_at = NULL");
  assert.equal(await store.claimStep(), null);
  await db.exec("UPDATE plans SET approved_at = now(), superseded_at = now()");
  assert.equal(await store.claimStep(), null);
  await db.exec("UPDATE plans SET superseded_at = NULL");
  const step = await claim();
  assert.equal(await store.claimStep(), null);
  await db.exec("UPDATE plans SET superseded_at = now()");
  await assert.rejects(store.beginAttempt(step), StaleLease);
  await assert.rejects(store.move(step, "done"), StaleLease);
  assert.deepEqual(await rows("SELECT * FROM attempts"), []);
});

async function addDependentStep() {
  await db.exec(`
    INSERT INTO resources VALUES ('${second}', '${id}', 'github', 'membership', 'y', '{}');
    INSERT INTO steps(id, plan_id, resource_id, action_id, position, target_state)
      VALUES ('${second}', '${id}', '${second}', 'GH1', 2, '${target}');
    INSERT INTO step_dependencies VALUES ('${second}', '${id}');
  `);
}

test("a paused prerequisite blocks handover and verification", async () => {
  await addDependentStep();
  await store.move(await claim(), "paused", { reason: "permission" });
  assert.equal(await store.claimStep(), null);
  assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "paused" }]);
  assert.deepEqual(await rows("SELECT * FROM jobs WHERE kind='verify'"), []);
});

for (const terminal of ["done", "failed"] as const) {
  test(`dependencies wait for ${terminal} and verification follows only the last step`, async () => {
    await addDependentStep();
    const first = await claim();
    assert.equal(first.id, id);
    assert.equal(await store.claimStep(), null);
    await store.move(first, terminal);
    assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "running" }]);
    const next = await claim();
    assert.equal(next.id, second);
    await store.move(next, "done");
    assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "verifying" }]);
    assert.deepEqual(await rows("SELECT state FROM jobs WHERE kind='verify'"), [{ state: "pending" }]);
  });
}

test("expired and replaced leases cannot write or finish another worker's attempt", async () => {
  const step = await claim();
  await store.beginAttempt(step);
  await assert.rejects(store.beginAttempt(step), StaleLease);
  await db.exec("UPDATE steps SET lease_until = now() - interval '1 second'");
  await assert.rejects(store.move(step, "done"), StaleLease);
  const recovered = await claim();
  assert.equal(recovered.leaseVersion, step.leaseVersion + 1);
  assert.equal(recovered.state, "needs_check");
  assert.equal(recovered.checkFailures, 1);
  await assert.rejects(store.beginAttempt(recovered), StaleLease);
  await assert.rejects(store.move(step, "failed"), StaleLease);
  let writes = 0;
  const executor = new StepExecutor(
    { observe: async () => ({ kind: "at_target", evidence: "already changed" }) },
    { apply: async () => { writes++; return { kind: "accepted" }; } },
    store, { delayMs: () => 0 });
  assert.equal(await executor.handle(recovered), "done");
  assert.equal(writes, 0);
  assert.deepEqual(await rows("SELECT outcome, finished_at FROM attempts"),
    [{ outcome: null, finished_at: null }]);
});

test("a lease lost before beginAttempt blocks the write even before replacement", async () => {
  const step = await claim();
  await db.exec("UPDATE steps SET lease_until = now()");
  await assert.rejects(store.beginAttempt(step), StaleLease);
  await db.exec("UPDATE steps SET lease_until = now() + interval '1 minute', lease_version = lease_version + 1");
  await assert.rejects(store.beginAttempt(step), StaleLease);
  await assert.rejects(store.move(step, "done"), StaleLease);
  assert.deepEqual(await rows("SELECT * FROM attempts"), []);
});

const outcomes: WriteOutcome[] = [
  { kind: "accepted" }, { kind: "conflict" }, { kind: "uncertain" }, { kind: "rejected" },
  { kind: "needs_person", reason: "permission" }, { kind: "retry_later", afterMs: 60000 },
];
for (const result of outcomes) {
  test(`executor records attempt before apply and saves ${result.kind} with the transition`, async () => {
    const step = await claim();
    let pending;
    const executor = new StepExecutor(
      { observe: async () => ({ kind: "not_at_target", evidence: "open" }) },
      { apply: async () => {
        pending = await rows("SELECT number, length(request_hash) AS size, outcome FROM attempts");
        return result;
      } }, store, { delayMs: () => 60000 });
    const state = await executor.handle(step);
    assert.deepEqual(pending, [{ number: 1, size: 64, outcome: null }]);
    assert.deepEqual(await rows("SELECT outcome, finished_at IS NOT NULL AS finished FROM attempts"),
      [{ outcome: result.kind, finished: true }]);
    assert.deepEqual(await rows("SELECT state, lease_until, attempts FROM steps"),
      [{ state, lease_until: null, attempts: 1 }]);
    assert.deepEqual(await rows("SELECT details->>'outcome' AS outcome FROM events WHERE type='step.moved'"),
      [{ outcome: result.kind }]);
    await assert.rejects(store.move(step, "done"), StaleLease);
    if (result.kind === "retry_later") assert.equal(await store.claimStep(), null);
    if (result.kind === "needs_person") {
      assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "paused" }]);
    }
  });
}

test("resume resets the retry budget without reusing an earlier attempt", async () => {
  const first = await claim();
  await store.beginAttempt(first);
  await store.move(first, "paused", { reason: "permission" });
  await db.exec(`
    UPDATE cases SET status = 'running';
    UPDATE steps SET state = 'needs_check', reason = NULL, attempts = 0, check_failures = 0;
  `);
  await store.move(await claim(), "retry_wait");
  const resumed = await claim();
  assert.equal(resumed.attempts, 0);
  await store.beginAttempt(resumed);
  await store.move(resumed, "done");
  assert.deepEqual(await rows("SELECT number, outcome FROM attempts ORDER BY number"), [
    { number: 1, outcome: "needs_person" }, { number: 2, outcome: "accepted" },
  ]);
});

test("lease expiry during event persistence rolls back attempts, transitions and job results", async () => {
  const step = await claim();
  const job = await store.claimJob();
  assert.ok(job);
  // Expire the lease deterministically after the event insert, before COMMIT.
  await db.exec(`
    CREATE FUNCTION expire_lease() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.type LIKE 'job.%' THEN
        UPDATE jobs SET lease_until = now();
      ELSE
        UPDATE steps SET lease_until = now();
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER expire_after_event AFTER INSERT ON events
      FOR EACH ROW EXECUTE FUNCTION expire_lease();
  `);
  try {
    await assert.rejects(store.beginAttempt(step), StaleLease);
    await assert.rejects(store.move(step, "done"), StaleLease);
    await assert.rejects(store.saveJob(job, "done"), StaleLease);
    assert.deepEqual(await rows("SELECT * FROM attempts"), []);
    assert.deepEqual(await rows("SELECT state, attempts FROM steps"), [{ state: "running", attempts: 0 }]);
    assert.deepEqual(await rows("SELECT state FROM jobs"), [{ state: "running" }]);
    assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "running" }]);
    assert.deepEqual(await rows("SELECT type FROM events ORDER BY type"),
      [{ type: "job.claimed" }, { type: "step.claimed" }]);
    // claim.sql requires expiry strictly before transaction start. Two transactions
    // can share a clock tick, so make the old leases unambiguously reclaimable.
    await db.exec(`
      UPDATE steps SET lease_until = now() - interval '1 second';
      UPDATE jobs SET lease_until = now() - interval '1 second';
    `);
    await assert.rejects(store.claimStep(), StaleLease);
    await assert.rejects(store.claimJob(), StaleLease);
    assert.deepEqual(await rows("SELECT lease_version FROM steps"), [{ lease_version: step.leaseVersion }]);
    assert.deepEqual(await rows("SELECT lease_version FROM jobs"), [{ lease_version: job.leaseVersion }]);
    assert.deepEqual(await rows("SELECT type FROM events ORDER BY type"),
      [{ type: "job.claimed" }, { type: "step.claimed" }]);
  } finally {
    await db.exec("DROP TRIGGER expire_after_event ON events; DROP FUNCTION expire_lease()");
  }
  // The failed claims must leave both rows available for recovery.
  const recovered = await claim();
  assert.equal(recovered.state, "needs_check");
  assert.equal(recovered.leaseVersion, step.leaseVersion + 1);
  const retried = await store.claimJob();
  assert.ok(retried);
  assert.equal(retried.leaseVersion, job.leaseVersion + 1);
});

test("failed event rolls back state, attempt outcome and verification job together", async () => {
  const step = await claim();
  await store.beginAttempt(step);
  await db.exec("ALTER TABLE events ADD CONSTRAINT reject_event CHECK (type <> 'case.moved')");
  try {
    await assert.rejects(store.move(step, "done"), /reject_event/);
    assert.deepEqual(await rows("SELECT state FROM steps"), [{ state: "running" }]);
    assert.deepEqual(await rows("SELECT outcome FROM attempts"), [{ outcome: null }]);
    assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "running" }]);
    assert.deepEqual(await rows("SELECT * FROM jobs WHERE kind='verify'"), []);
    assert.deepEqual(await rows("SELECT * FROM events WHERE type='step.moved'"), []);
  } finally {
    await db.exec("ALTER TABLE events DROP CONSTRAINT reject_event");
  }
  await store.move(step, "done");
});

test("job leases exclude other workers, guard persisted results and respect retry delays", async () => {
  const job = await store.claimJob();
  assert.ok(job);
  assert.equal(await store.claimJob(), null);
  await db.exec("UPDATE jobs SET lease_until = now()");
  await assert.rejects(store.saveJob(job, "done"), StaleLease);
  const replacement = await store.claimJob();
  assert.ok(replacement);
  assert.equal(replacement.failures, 1);
  assert.equal(replacement.leaseVersion, job.leaseVersion + 1);
  await assert.rejects(store.saveJob(job, "failed"), StaleLease);
  await assert.rejects(store.saveJob(replacement, "done", {
    persist: async tx => {
      await tx.query("UPDATE cases SET status = 'complete'");
      await tx.query("UPDATE jobs SET lease_until = now()");
    },
  }), StaleLease);
  assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "running" }]);
  await store.saveJob(replacement, "pending", { delayMs: 60000 });
  assert.equal(await store.claimJob(), null);
  await db.exec("UPDATE jobs SET next_run_at = now()");
  const retry = await store.claimJob();
  assert.ok(retry);
  await store.saveJob(retry, "done");
  assert.equal(await store.claimJob(), null);
  assert.deepEqual(await rows("SELECT state, failures, lease_until FROM jobs"),
    [{ state: "done", failures: 2, lease_until: null }]);
});
