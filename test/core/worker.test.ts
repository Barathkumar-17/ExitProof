import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Worker, parseLeaseSeconds } from "../../src/execution/worker";
import { crashWorker } from "./crash-worker";
import { createTestDb } from "./test-db";

test("lease configuration preserves the default and rejects invalid durations", () => {
  assert.equal(parseLeaseSeconds(undefined), undefined);
  assert.equal(parseLeaseSeconds("20"), 20);
  for (const value of ["", "0", "-5", "0.1", "20s", "2147483648"]) {
    assert.throws(() => parseLeaseSeconds(value));
  }
});

test("a real worker exits after a durable write and a new worker finishes without repeating it", async t => {
  const { db, pool } = await createTestDb();
  t.after(() => db.close());
  const id = randomUUID();
  const person = (name: string) => ({ name, githubUsername: name, email: name + "@example.com" });
  await db.query("INSERT INTO cases(id,leaver,successor,status,created_by) VALUES($1,$2,$3,'discovering','admin')",
    [id, person("leaver"), person("successor")]);
  await db.query("INSERT INTO jobs(id,case_id,kind) VALUES($1,$1,'discover')", [id]);
  const first = new Worker(pool, { mode: "simulated" });
  assert.ok(await first.tick());
  const rows = async (sql: string) => (await db.query(sql)).rows;
  assert.deepEqual(await rows("SELECT status,blockers FROM cases"), [{ status: "awaiting_approval", blockers: [] }]);
  assert.equal((await rows("SELECT * FROM snapshots")).length, 9);
  // Seed an approved plan here to exercise the worker independently of the case service.
  await db.exec(`
    INSERT INTO plans(id,case_id,version,plan_hash,approved_at,approved_by,key_choices)
      SELECT '${id}', '${id}', 1, 'test', now(), 'admin', jsonb_agg(id) FROM resources WHERE kind='deploy_key';
    INSERT INTO steps(id,plan_id,resource_id,action_id,position,target_state)
      SELECT id, '${id}', id, metadata->'target'->>'actionId',
        CASE WHEN kind IN ('task','issue') THEN 2 ELSE 1 END, metadata->'target' FROM resources;
    INSERT INTO step_dependencies SELECT a.id,b.id FROM resources a JOIN resources b ON a.provider=b.provider
      WHERE a.kind IN ('task','issue') AND b.kind IN ('membership','deploy_key');
    UPDATE cases SET status='running';
  `);
  await crashWorker(pool, "GH1", "20");
  assert.deepEqual(await rows(`SELECT lease_until - updated_at BETWEEN interval '20 seconds'
    AND interval '22 seconds' AS configured FROM steps WHERE action_id='GH1'`), [{ configured: true }]);
  assert.deepEqual(await rows("SELECT world->'member' AS member FROM simulator_worlds"), [{ member: false }]);
  await db.exec("UPDATE steps SET lease_until=now()-interval '1 second' WHERE state='running'");
  const restarted = new Worker(pool, { mode: "simulated" });
  for (let i = 0; i < 20 && await restarted.tick(); i++) { /* drain ready work */ }
  assert.deepEqual(await rows("SELECT status FROM cases"), [{ status: "complete" }]);
  assert.equal((await rows("SELECT * FROM verifications WHERE verdict='closed'")).length, 9);
  assert.equal((await rows("SELECT * FROM attempts")).length, 9);
  assert.deepEqual(await rows("SELECT jsonb_array_length(world->'writes') AS writes FROM simulator_worlds"), [{ writes: 9 }]);
  const abort = new AbortController();
  abort.abort();
  await restarted.run(abort.signal);
});
