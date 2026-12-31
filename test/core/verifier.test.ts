import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import type { StateReader } from "../../src/core/contracts";
import { PostgresStore, StaleLease } from "../../src/db/store";
import { runVerification } from "../../src/services/verifier";
import { createTestDb } from "./test-db";

const { db, pool } = await createTestDb();
const store = new PostgresStore(pool);
const id = randomUUID();
const target = { actionId: "GH1", params: { org: "demo", username: "leaver" } };
const open: StateReader = { async observe() { return { kind: "not_at_target", evidence: "still present" }; } };
const closed: StateReader = { async observe() { return { kind: "at_target", evidence: "absent" }; } };

after(async () => { await db.close(); });
beforeEach(async () => {
  await db.exec(`
    TRUNCATE cases CASCADE;
    INSERT INTO cases(id, leaver, successor, created_by, status)
      VALUES ('${id}', '{}', '{}', 'test', 'verifying');
    INSERT INTO plans(id, case_id, version, plan_hash, approved_at)
      VALUES ('${id}', '${id}', 1, 'hash', now());
    INSERT INTO resources VALUES ('${id}', '${id}', 'github', 'membership', 'x', '${JSON.stringify({ target })}');
    INSERT INTO steps(id, plan_id, resource_id, action_id, position, target_state, state)
      VALUES ('${id}', '${id}', '${id}', 'GH1', 1, '${JSON.stringify(target)}', 'done');
    INSERT INTO jobs(id, case_id, kind) VALUES ('${id}', '${id}', 'verify');
  `);
});

async function run(reader: StateReader) {
  const job = await store.claimJob();
  assert.ok(job);
  await runVerification(pool, store, job, reader);
}
async function rows(sql: string) {
  return (await db.query(sql)).rows;
}
async function due() {
  await db.exec("UPDATE jobs SET next_run_at = now() WHERE state = 'pending'");
}

test("an open completed step schedules 5, 15, 60 second jobs before publishing results", async () => {
  for (const delay of [5, 15, 60]) {
    await run(open);
    assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "verifying" }]);
    assert.deepEqual(await rows("SELECT verdict FROM verifications"), []);
    assert.deepEqual(await rows(`SELECT round(extract(epoch FROM next_run_at - created_at))::int AS delay
      FROM jobs j JOIN events e ON e.details->>'jobId' = j.id::text
      WHERE state = 'pending' AND e.type = 'verification.scheduled'`), [{ delay }]);
    assert.equal(await store.claimJob(), null);
    await due();
    // Expired leases must not consume a recheck.
    assert.ok(await store.claimJob());
    await db.exec("UPDATE jobs SET lease_until = now() - interval '1 second' WHERE state = 'running'");
  }
  await run(open);
  assert.deepEqual(await rows("SELECT verdict FROM verifications"), [{ verdict: "still_open" }]);
  assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "complete_with_gaps" }]);
  assert.deepEqual(await rows("SELECT id FROM jobs WHERE state <> 'done'"), []);
});

test("a fresh trusted read can close the case after a stale read", async () => {
  await run(open);
  await due();
  await run(closed);
  assert.deepEqual(await rows("SELECT verdict, evidence FROM verifications"), [{ verdict: "closed", evidence: "absent" }]);
  assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "complete" }]);
});

test("untrusted reads never prove closure, even after a completed step", async () => {
  const readers: StateReader[] = [
    { async observe() { throw new Error("failed"); } },
    { async observe() { return { kind: "at_target", evidence: "  " }; } },
    { async observe() { return { kind: "needs_person", reason: "permission" }; } },
    { async observe() { return { kind: "inconclusive", reason: "conflicting_evidence" }; } },
  ];
  for (const reader of readers) {
    await run(reader);
    assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "complete_with_gaps" }]);
    assert.deepEqual(await rows("SELECT DISTINCT verdict FROM verifications"), [{ verdict: "unknown" }]);
    await db.exec(`UPDATE cases SET status = 'verifying';
      INSERT INTO jobs(id, case_id, kind) VALUES ('${randomUUID()}', '${id}', 'verify');`);
  }
});

test("superseded steps and archived resources cannot trigger rechecks", async () => {
  await db.exec(`UPDATE plans SET superseded_at = now();
    INSERT INTO plans(id, case_id, version, plan_hash, approved_at)
      VALUES ('${randomUUID()}', '${id}', 2, 'hash2', now());
    INSERT INTO resources VALUES ('${randomUUID()}', '${id}', 'github', 'membership', 'old',
      '${JSON.stringify({ archived: true, target })}');`);
  await run(open);
  assert.deepEqual(await rows("SELECT verdict FROM verifications"), [{ verdict: "still_open" }]);
});

test("an unknown creator forces unknown only for unselected keys, both keys are read", async () => {
  const selected = randomUUID();
  const unselected = randomUUID();
  for (const keyId of [selected, unselected]) {
    const metadata = { ownership: "unknown", target: { actionId: "GH3", params: { owner: "demo", repo: "repo", keyId } } };
    await db.query("INSERT INTO resources VALUES ($1, $2, 'github', 'deploy_key', $3, $4)",
      [keyId, id, keyId, JSON.stringify(metadata)]);
  }
  await db.query("UPDATE plans SET key_choices = $1", [JSON.stringify([selected])]);
  let reads = 0;
  await run({ async observe(t) { reads++; return closed.observe(t); } });
  assert.equal(reads, 3);
  assert.deepEqual(await rows("SELECT resource_id FROM verifications WHERE verdict = 'unknown'"),
    [{ resource_id: unselected }]);
  assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "complete_with_gaps" }]);
});

test("lease loss while reading prevents case completion and result persistence", async () => {
  await assert.rejects(run({ async observe(t) {
    await db.exec("UPDATE jobs SET lease_until = now() - interval '1 second'");
    return closed.observe(t);
  } }), StaleLease);
  assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "verifying" }]);
  assert.deepEqual(await rows("SELECT id FROM verifications"), []);
});
