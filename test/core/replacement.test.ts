import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import { DatabaseCaseService } from "../../src/services/database-service";
import { Replacements } from "../../src/services/replacements";
import { Worker } from "../../src/execution/worker";
import type { KeyIO } from "../../src/providers/key-io";
import type { ReplacementView } from "../../src/core/replacement";
import { createTestDb } from "./test-db";

const { db, pool } = await createTestDb();
const actor = { email: "admin@example.com" };
const service = new DatabaseCaseService(pool);
const person = (name: string) => ({ name, email: name+"@example.com", githubUsername: name+"-gh" });
const publicKey = "ssh-ed25519 " + Buffer.concat([Buffer.from([0,0,0,11]), Buffer.from("ssh-ed25519"), Buffer.from([0,0,0,32]), Buffer.alloc(32, 7)]).toString("base64");
beforeEach(async () => { await db.exec("TRUNCATE cases, idempotency_keys CASCADE"); });
after(() => db.close());

async function setup(io?: KeyIO) {
  const { id } = await service.create({ leaver: person("leaver"), successor: person("successor") }, { actor, idempotencyKey: randomUUID() });
  await service.discover(id, { actor });
  await new Worker(pool, { mode: "simulated" }).tick();
  const itemId = (await service.get(id)).items.find(i => i.kind === "deploy_key" && i.ownership === "leaver")!.id;
  const restart = () => new Replacements(pool, "simulated", io ? () => io : undefined);
  const prepare = { action: "prepare", itemId, publicKey, readOnly: true } as const;
  await assert.rejects(restart().execute(id, { ...prepare, publicKey: "invalid" }, actor.email), { code: "INVALID_INPUT" });
  const draft = await restart().execute(id, prepare, actor.email);
  const send = (action: "approve" | "confirm" | "check" | "rollback" | "cancel", view: ReplacementView = draft) =>
    restart().execute(id, { action, id: view.id, hash: view.hash }, actor.email);
  return { id, itemId, draft, send, restart };
}

test("database simulator preserves the original key until approval, verified add and deployment confirmation", async () => {
  const { id, draft, send, restart } = await setup();
  const ids = async () => (await db.query<{id:string}>("SELECT jsonb_object_keys(world->'keys') AS id FROM simulator_worlds")).rows.map(r => r.id).sort();
  assert.deepEqual(await ids(), ["101","102","103"]);
  assert.equal(JSON.stringify(draft).includes(publicKey), false);
  await assert.rejects(send("confirm"), { code: "PLAN_CHANGED" });
  await assert.rejects(send("approve", { ...draft, hash: "x".repeat(64) }), { code: "PLAN_CHANGED" });
  await assert.rejects(service.discover(id, { actor }), { code: "INVALID_STATE" });
  await assert.rejects(service.createPlan(id, [], { actor }), { code: "INVALID_STATE" });
  const added = await send("approve");
  assert.equal(added.state, "confirm");
  assert.equal(added.canRollback, true);
  assert.deepEqual(await restart().get(id), added);
  assert.deepEqual(await ids(), ["1001","101","102","103"]);
  await assert.rejects(send("approve"), { code: "PLAN_CHANGED" });
  assert.equal((await send("confirm")).state, "complete");
  assert.deepEqual(await ids(), ["1001","102","103"]);
  await assert.rejects(service.createPlan(id, [], { actor }), { code: "PLAN_BLOCKED" });
  await service.discover(id, { actor });
  await new Worker(pool, { mode: "simulated" }).tick();
  assert.equal((await service.get(id)).items.some(i => i.label.includes("old-laptop")), false);
});

function fake() {
  const keys = [{ id: "101", title: "old", key: "old", readOnly: true }];
  const calls: string[] = [];
  let fault = "";
  const fail = (stage: string) => { if (stage === fault) { fault = ""; throw new Error("interrupted"); } };
  const io: KeyIO = {
    async list() { calls.push("read"); fail("list"); return structuredClone(keys); },
    async add(key, title, readOnly) {
      calls.push("add"); keys.push({ id: "202", title, key, readOnly }); fail("add"); return "202";
    },
    async remove(id) {
      calls.push("remove " + id);
      const index = keys.findIndex(k => k.id === id);
      assert.ok(index >= 0);
      keys.splice(index, 1);
      fail("remove");
    },
    async close() { fail("close"); },
  };
  return { io, calls, keys, crash: (stage: string) => { fault = stage; } };
}

for (const stage of ["list","add","close"]) test("resume after interruption at " + stage + " never sends a second add", async () => {
  const fakeKeys = fake();
  const { send } = await setup(fakeKeys.io);
  fakeKeys.crash(stage);
  if (stage === "close") await assert.rejects(send("approve"));
  else assert.equal((await send("approve")).state, "adding");
  const ready = await send("check");
  assert.equal(ready.state, "confirm");
  assert.equal(fakeKeys.calls.filter(c => c === "add").length, 1);
  assert.ok(fakeKeys.keys.some(k => k.id === "101"));
  if (stage !== "list") await assert.rejects(send("rollback"), { code: "PLAN_CHANGED" });
  fakeKeys.crash("remove");
  assert.equal((await send("confirm")).state, "removing");
  assert.equal((await send("check")).state, "complete");
  assert.deepEqual(fakeKeys.calls.filter(c => c.startsWith("remove")), ["remove 101"]);
});

test("rollback recovery removes only the acknowledged key after a separate decision", async () => {
  const f = fake();
  const { send } = await setup(f.io);
  await send("approve");
  f.crash("close");
  await assert.rejects(send("rollback"));
  assert.equal((await send("check")).state, "rolled_back");
  assert.deepEqual(f.keys.map(k => k.id), ["101"]);
  assert.deepEqual(f.calls.filter(c => c.startsWith("remove")), ["remove 202"]);
});

test("pre-existing public keys cannot be claimed or removed by the case", async () => {
  const f = fake();
  f.keys.push({ id: "333", key: publicKey, readOnly: true, title: "existing" });
  const { send } = await setup(f.io);
  assert.equal((await send("approve")).state, "adding");
  await assert.rejects(send("rollback"), { code: "PLAN_CHANGED" });
  assert.equal((await send("cancel")).state, "cancelled");
  assert.deepEqual(f.calls, ["read"]);
});
