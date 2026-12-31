import assert from "node:assert/strict";
import { test } from "node:test";
import { Worker } from "../../src/execution/worker";
import { getCaseService } from "../../src/services";
import { DatabaseCaseService } from "../../src/services/database-service";
import { FixtureCaseService, sampleCase } from "../../src/services/fixture-service";
import { createTestDb } from "./test-db";

test("switching mode never serves a fixture as database data", async () => {
  const original = process.env.DATA_MODE;
  try {
    process.env.DATA_MODE = "fixture";
    const fixture = getCaseService();
    assert.ok(fixture instanceof FixtureCaseService);
    process.env.DATA_MODE = "database";
    assert.ok(getCaseService() instanceof DatabaseCaseService);
    process.env.DATA_MODE = "fixture";
    assert.equal(getCaseService(), fixture);
  } finally {
    if (original === undefined) delete process.env.DATA_MODE;
    else process.env.DATA_MODE = original;
  }
});

test("independently loaded routes do not reuse another route's database service", async () => {
  const original = process.env.DATA_MODE;
  try {
    process.env.DATA_MODE = "database";
    const route = "../../src/services/index.ts?route=approval";
    const other: typeof import("../../src/services") = await import(route);
    assert.equal(other.getCaseService(), other.getCaseService());
    assert.notEqual(other.getCaseService(), getCaseService());
  } finally {
    if (original === undefined) delete process.env.DATA_MODE;
    else process.env.DATA_MODE = original;
  }
});

test("confirmation invalidates the old plan and survives rediscovery", async t => {
  const { pool, db } = await createTestDb();
  t.after(() => db.close());
  const service = new DatabaseCaseService(pool);
  const worker = new Worker(pool, { mode: "simulated" });
  const { leaver, successor } = sampleCase();
  const actor = { email: "admin@example.com" };
  const options = { actor, idempotencyKey: "create" };
  const { id } = await service.create({ leaver, successor }, options);
  await service.discover(id, { actor });
  await worker.tick();
  const first = await service.createPlan(id, [], { actor });
  const chosen = first.identities.find(i => i.role === "leaver")!;
  await db.query("UPDATE identities SET confidence='uncertain' WHERE id=$1", [chosen.id]);
  const pending = await service.confirmIdentity(chosen.id, { actor });
  assert.equal(pending.status, "discovering");
  assert.equal(pending.plan, null);
  assert.deepEqual(pending.steps, []);
  await assert.rejects(service.confirmIdentity(chosen.id, { actor }), { code: "INVALID_STATE" });
  await worker.tick();
  assert.deepEqual((await db.query("SELECT confirmed_by FROM identities WHERE id=$1", [chosen.id])).rows,
    [{ confirmed_by: actor.email }]);
  const second = await service.createPlan(id, [], { actor });
  assert.equal(second.plan?.version, 2);
  await db.exec("DELETE FROM step_dependencies");
  await assert.rejects(service.approvePlan(second.plan!.id, second.plan!.hash,
    { actor, idempotencyKey: "approve" }), { code: "PLAN_CHANGED" });
  assert.equal(await worker.tick(), false);
});
