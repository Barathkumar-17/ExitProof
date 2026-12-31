import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import { ProviderReadError } from "../../src/core/contracts";
import { PostgresStore, StaleLease } from "../../src/db/store";
import { runDiscovery } from "../../src/services/discovery";
import { createSimulatedAdapters, createWorld } from "../../src/simulator";
import { createTestDb } from "./test-db";

const { db, pool } = await createTestDb();
const store = new PostgresStore(pool);
const id = randomUUID();
const leaver = { name: "Leaver", email: "leaver@example.com", githubUsername: "leaver-gh" };
const successor = { name: "Successor", email: "successor@example.com", githubUsername: "successor-gh" };
beforeEach(async () => {
  await db.exec("TRUNCATE cases CASCADE");
  await db.query("INSERT INTO cases(id, leaver, successor, created_by) VALUES ($1,$2,$3,'test')",
    [id, JSON.stringify(leaver), JSON.stringify(successor)]);
});
after(async () => { await db.close(); });

async function claim() {
  await db.query("UPDATE cases SET status='discovering' WHERE id=$1", [id]);
  await db.query("INSERT INTO jobs(id, case_id, kind) VALUES ($1,$2,'discover')", [randomUUID(), id]);
  const job = await store.claimJob();
  assert.ok(job);
  return job;
}

test("discovery records both people, connections, original owners and a new snapshot per read", async () => {
  const world = createWorld();
  const adapters = createSimulatedAdapters(world);
  await runDiscovery(pool, store, await claim(), adapters);
  assert.deepEqual((await db.query("SELECT status,blockers,connections->'github'->'isAdmin' AS admin FROM cases")).rows,
    [{ status: "awaiting_approval", blockers: [], admin: true }]);
  assert.equal((await db.query("SELECT id FROM identities")).rows.length, 6);
  assert.equal((await db.query("SELECT id FROM snapshots")).rows.length, 9);
  assert.deepEqual((await db.query(`SELECT original_owner, length(response_hash) AS size FROM snapshots
    JOIN resources ON resources.id=resource_id WHERE external_id='101'`)).rows,
  [{ original_owner: "leaver-gh", size: 64 }]);
  delete world.keys["101"];
  await runDiscovery(pool, store, await claim(), adapters);
  assert.equal((await db.query("SELECT id FROM snapshots")).rows.length, 17);
  assert.deepEqual((await db.query("SELECT external_id FROM resources WHERE metadata->>'archived'='true'")).rows,
    [{ external_id: "101" }]);
  assert.deepEqual(world.writes, []);
});

test("uncertain matches require confirmation, which stays bound to the same account", async () => {
  const adapters = createSimulatedAdapters();
  const find = adapters.github.findPerson;
  adapters.github.findPerson = async person => (await find(person)).map(match =>
    person.email === leaver.email ? { ...match, confidence: "uncertain" } : match);
  await runDiscovery(pool, store, await claim(), adapters);
  assert.match(JSON.stringify((await db.query("SELECT blockers FROM cases")).rows), /github.*confirm/i);
  assert.equal((await db.query("SELECT id FROM resources WHERE provider='github'")).rows.length, 0);
  await db.query("UPDATE identities SET confirmed_by='admin' WHERE confidence='uncertain'");
  await runDiscovery(pool, store, await claim(), adapters);
  assert.deepEqual((await db.query("SELECT blockers FROM cases")).rows, [{ blockers: [] }]);
  assert.equal((await db.query("SELECT id FROM resources WHERE provider='github'")).rows.length, 5);
  adapters.github.findPerson = async () => [];
  await runDiscovery(pool, store, await claim(), adapters);
  assert.equal((await db.query("SELECT id FROM identities WHERE provider='github'")).rows.length, 0);
  assert.match(JSON.stringify((await db.query("SELECT blockers FROM cases")).rows), /github/i);
});

test("failed provider reads return a retryable case without partial resources", async () => {
  const adapters = createSimulatedAdapters();
  adapters.asana.discover = async () => { throw new ProviderReadError("asana", "permission"); };
  await runDiscovery(pool, store, await claim(), adapters);
  assert.deepEqual((await db.query("SELECT status,state FROM cases JOIN jobs ON cases.id=jobs.case_id")).rows,
    [{ status: "awaiting_approval", state: "failed" }]);
  assert.match(JSON.stringify((await db.query("SELECT blockers FROM cases")).rows), /asana.*permission/i);
  assert.equal((await db.query("SELECT id FROM resources")).rows.length, 0);
});

test("a stale discovery result cannot overwrite a newer claim", async () => {
  const job = await claim();
  await db.query("UPDATE jobs SET lease_version=lease_version+1");
  await assert.rejects(runDiscovery(pool, store, job, createSimulatedAdapters()), StaleLease);
  assert.deepEqual((await db.query("SELECT status FROM cases")).rows, [{ status: "discovering" }]);
  assert.equal((await db.query("SELECT id FROM snapshots")).rows.length, 0);
});
