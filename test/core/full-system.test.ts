import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { actions } from "../../src/core/contracts";
import { Worker } from "../../src/execution/worker";
import { DatabaseCaseService } from "../../src/services/database-service";
import { sampleCase } from "../../src/services/fixture-service";
import { createWorld, type World } from "../../src/simulator";
import { faultNames } from "../../src/simulator/faults";
import { crashWorker } from "./crash-worker";
import { createTestDb } from "./test-db";

let system: Awaited<ReturnType<typeof createTestDb>>;
before(async () => { system = await createTestDb(); });
after(async () => { await system.db.close(); });
const actor = { email: "admin@example.com" };
const { leaver, successor } = sampleCase();

for (const name of faultNames) for (const actionId of ["GH1", "GH3", "CL1", "AS1"] as const) {
  test(`full system: ${name} on ${actionId}`, async () => {
    const { db, pool } = system;
    const service = new DatabaseCaseService(pool);
    const key = name + actionId;
    const { id } = await service.create({ leaver, successor }, { actor, idempotencyKey: key });
    const world = async () => {
      const result = await db.query<{ world: World }>("SELECT world FROM simulator_worlds WHERE case_id=$1", [id]);
      return result.rows[0]!.world;
    };
    await service.discover(id, { actor });
    assert.ok(await new Worker(pool, { mode: "simulated" }).tick());
    const discovered = await service.get(id);
    const selected = discovered.items.find(i => i.kind === "deploy_key" && i.ownership === "leaver")!;
    if (name === "stale_read" && actionId === "GH3") {
      // Force the other key to sort first in verification. It must not consume
      // the stale observation belonging to the selected key.
      const other = discovered.items.find(i => i.ownership === "unknown")!;
      const firstId = "00000000-0000-4000-8000-000000000001";
      await db.query(`UPDATE resources SET metadata=metadata || '{"archived":true}'::jsonb WHERE id=$1`, [other.id]);
      await db.query(`INSERT INTO resources(id, case_id, provider, kind, external_id, metadata)
        SELECT $1,case_id,provider,kind,'legacy-copy',metadata-'archived' FROM resources WHERE id=$2`,
      [firstId, other.id]);
      await db.query("UPDATE snapshots SET resource_id=$1 WHERE resource_id=$2", [firstId, other.id]);
    }
    const { plan } = await service.createPlan(id, [selected.id], { actor });
    assert.ok(plan);
    const approved = await service.approvePlan(plan.id, plan.hash, { actor, idempotencyKey: "approve-" + key });
    const affected = approved.steps.find(step => step.actionId === actionId)!;
    assert.deepEqual((await world()).writes, []);

    if (name === "crash_after_write") {
      await crashWorker(pool, actionId);
      assert.equal((await world()).writes.filter(action => action === actionId).length, 1);
      const expired = await db.query(`UPDATE steps SET lease_until=now()-interval '1 second'
        WHERE id=$1 AND state='running' AND lease_until IS NOT NULL RETURNING id`, [affected.id]);
      assert.equal(expired.rows.length, 1);
    }
    const worker = new Worker(pool, { mode: "simulated",
      fault: name === "crash_after_write" ? null : { name, actionId } });
    let pauses = 0;
    let rechecks = 0;
    for (let tick = 0; tick < 32; tick++) {
      // Advance only the durable timers. Production retry and scheduling code runs unchanged.
      await db.query("UPDATE steps SET next_run_at=now() WHERE id=$1 AND next_run_at>now()", [affected.id]);
      const due = await db.query(`UPDATE jobs SET next_run_at=now() WHERE case_id=$1
        AND kind='verify' AND state='pending' AND next_run_at>now() RETURNING id`, [id]);
      if (due.rows.length) {
        rechecks++;
        assert.ok((await service.report(id)).items.every(i => !i.result));
      }
      if (await worker.tick()) continue;
      const view = await service.get(id);
      if (view.status !== "paused") break;
      pauses++;
      assert.equal(view.steps.find(s => s.id === affected.id)?.reason, "reconnect");
      assert.ok(!(await world()).writes.includes(actionId));
      await service.resume(id, actions[actionId].provider, { actor });
    }
    assert.equal(pauses, Number(name === "expired_login"));
    assert.equal(rechecks, Number(name === "stale_read"));
    const outcomes = await db.query<{ outcome: string | null }>(
      "SELECT outcome FROM attempts WHERE step_id=$1 ORDER BY number", [affected.id]);
    const expected = {
      rate_limit: ["retry_later", "accepted"], timeout_before: ["uncertain", "accepted"],
      lost_response: ["uncertain"], crash_after_write: [null], expired_login: ["accepted"], stale_read: ["accepted"],
    };
    assert.deepEqual(outcomes.rows.map(row => row.outcome), expected[name]);

    const final = await world();
    const original = createWorld();
    delete original.keys["101"];
    for (const issue of Object.values(original.issues)) issue.assignee = "successor-gh";
    for (const task of Object.values(original.tasks)) task.assignee = "as-successor";
    assert.deepEqual({ ...final, writes: [...final.writes].sort() }, {
      ...original, member: false, banned: true, project: { ...original.project, members: ["as-successor"] },
      writes: ["AS1", "AS2", "AS2", "CL1", "GH1", "GH3", "GH4", "GH4"],
    });
    const report = await service.report(id);
    assert.equal(report.status, "complete_with_gaps");
    assert.deepEqual(report.counts, { closed: 8, unknown: 1, still_open: 0 });
    for (const item of report.items) {
      assert.equal(item.result?.verdict, item.ownership === "unknown" ? "unknown" : "closed");
    }
    assert.ok((await service.get(id)).steps.every(step => step.state === "done"));
  });
}
