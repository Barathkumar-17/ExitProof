import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { createTestDb } from "./test-db";
import { migrate } from "../../src/db/migrate";
import { DatabaseCaseService } from "../../src/services/database-service";
import { Worker } from "../../src/execution/worker";
import { evidence } from "../../src/services/evidence";

const { db, pool } = await createTestDb();
after(() => db.close());
const service = new DatabaseCaseService(pool);
const person = (name: string) => ({ name, email: name + "@example.com", githubUsername: name + "-gh" });
const opts = () => ({ actor: { email: "admin@example.com" }, idempotencyKey: randomUUID() });
const create = () => service.create({ leaver: person("leaver"), successor: person("successor") }, opts());

test("existing events are backfilled once and rolled-back appends leave the same head", async () => {
  const { id } = await create();
  await service.discover(id, opts());
  await db.exec(`DROP TRIGGER append_event ON events;
    DROP TABLE event_heads;
    ALTER TABLE events DROP COLUMN seq, DROP COLUMN previous, DROP COLUMN event_hash;
    DROP FUNCTION chain_event(),evidence_time(timestamptz),evidence_digest(text,jsonb);
    DELETE FROM schema_updates WHERE version='005-evidence'`);
  await migrate(pool);
  await migrate(pool);
  await db.exec(`BEGIN;
    INSERT INTO events(id,case_id,type,actor) SELECT gen_random_uuid(),id,'example','worker' FROM cases;
    ROLLBACK`);
  assert.equal((await evidence(pool,id)).eventCount, 2);
  await db.query("DELETE FROM events WHERE case_id=$1 AND seq=2", [id]);
  await assert.rejects(evidence(pool,id), /Incomplete/);
});

test("real simulated case exports approval, steps, gaps and checks while withholding provider data", async () => {
  const { id } = await create();
  await db.query("DELETE FROM jobs WHERE case_id<>$1", [id]);
  const worker = new Worker(pool, { mode: "simulated" });
  await service.discover(id, opts());
  await worker.tick();
  const item = (await service.get(id)).items.find(i => i.label.includes("old-laptop"))!;
  const plan = (await service.createPlan(id, [item.id], opts())).plan!;
  await service.approvePlan(plan.id, plan.hash, opts());
  for (let i=0; i<20 && await worker.tick(); i++) { /* drain */ }
  await db.exec("UPDATE verifications SET evidence='private raw response'");
  const pkg = await evidence(pool,id);
  const json = JSON.stringify(pkg);
  assert.doesNotMatch(json, /@|old-laptop|private raw|leaver-gh/);
  assert.ok(json.includes(plan.hash));
  const report = JSON.parse(json).payload;
  assert.equal(report.plans[0].approved, true);
  assert.equal(report.checks.length, 9);
  assert.equal(report.actions.length, 8);
  assert.equal(report.gaps.items.length, 1);
  await db.query("UPDATE events SET details='{}',actor='changed' WHERE case_id=$1 AND seq=1", [id]);
  await assert.rejects(evidence(pool,id));
});
