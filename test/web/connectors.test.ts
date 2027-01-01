import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { AppError } from "../../src/core/api";
import { connectorSchema, type Draft, type Route } from "../../src/core/connector";
import { migrate } from "../../src/db/migrate";
import { ATLAS_EXAMPLE_DRAFT, ATLAS_EXAMPLE_ROUTES, type ConnectorReader } from "../../src/providers";
import { connectorDigest, connectorService, Connectors, simulatedSource, type ConnectorRow, type ConnectorSource } from "../../src/services/connectors";
import { createTestDb } from "../core/test-db";

const { db, pool } = await createTestDb();
after(() => db.close());
beforeEach(() => db.exec("TRUNCATE scan_connectors").then(() => undefined));

const actor = { email: "admin@example.com" };
const changed = { code: "PLAN_CHANGED" }, refused = { code: "INVALID_STATE" };

/** An injected service that counts its calls. It never touches a network. */
function fake(change: Partial<ConnectorSource> = {}) {
  const calls = { search: 0, draft: 0, read: 0, closed: 0 };
  const base = simulatedSource();
  const reader: ConnectorReader = { read: (route, page) => { calls.read++; return (change.reader ?? base.reader).read(route, page); } };
  const source: ConnectorSource = {
    search: async service => { calls.search++; return (change.search ?? base.search)(service); },
    draft: async (service, routes) => { calls.draft++; return (change.draft ?? base.draft)(service, routes); },
    reader, close: async () => { calls.closed++; },
  };
  return { calls, open: () => source };
}
const stored = (more: Partial<ConstructorParameters<typeof Connectors>[0]> = {}) => new Connectors({ db: pool, simulated: true, open: simulatedSource, ...more });

test("a draft is saved unapproved, and only its approval allows a scan", async () => {
  const { calls, open } = fake();
  const service = stored({ open });
  const draft = await service.draft("atlas");
  assert.equal(draft.approved, false);
  assert.equal(draft.result, null);
  assert.ok(draft.tests.length >= 10 && draft.tests.every(check => check.passed));
  assert.ok(draft.gaps.some(gap => gap.includes("No AI model")));
  await assert.rejects(service.scan(draft), refused);
  assert.equal(calls.read, 0, "nothing is read before approval");
  const approved = await service.approve(draft, actor);
  assert.deepEqual(approved, { ...draft, approved: true });
  assert.equal(calls.read, 0, "approval reads no accounts");
  const scanned = await service.scan(approved);
  assert.deepEqual(scanned.result?.accounts, ["acct-1", "acct-2", "acct-3"]);
  assert.equal(scanned.result?.complete, true);
  assert.equal(scanned.hash, draft.hash);
  assert.equal(calls.closed, 3, "every operation closes its connection");
  for (const table of ["cases", "jobs", "events"]) assert.equal((await db.query(`SELECT 1 FROM ${table}`)).rows.length, 0, table);
});

test("versions, the approver and results survive a new process and repeated migrations", async () => {
  const draft = await stored().draft("atlas");
  await stored().approve(draft, actor);
  await stored().approve(draft, { email: "second@example.com" });
  const scanned = await stored().scan(draft);
  await migrate(pool);
  await migrate(pool);
  assert.deepEqual(await stored().list(), { items: [scanned], simulated: true });
  const { rows } = await db.query<{ approved_by: string }>("SELECT approved_by FROM scan_connectors WHERE approved_at IS NOT NULL");
  assert.deepEqual(rows, [{ approved_by: "admin@example.com" }], "the first approval is kept");
});

test("migration 006 installs once on an older database and keeps its data", async () => {
  await db.exec(`DROP TABLE scan_connectors; DELETE FROM schema_updates WHERE version='006-connectors';
    INSERT INTO scan_rosters(scope,people) VALUES ('kept','[]')`);
  await migrate(pool);
  await migrate(pool);
  assert.equal((await db.query("SELECT 1 FROM scan_rosters WHERE scope='kept'")).rows.length, 1);
  assert.equal((await db.query("SELECT 1 FROM schema_updates WHERE version='006-connectors'")).rows.length, 1);
  assert.equal((await stored().draft("atlas")).approved, false);
});

test("a new draft replaces the old version, approved or not", async () => {
  const first = await stored().draft("atlas");
  await stored().approve(first, actor);
  const second = await stored().draft("atlas");
  assert.notEqual(second.id, first.id);
  assert.equal(second.approved, false, "approval is never carried over");
  await assert.rejects(stored().scan(first), changed);
  await assert.rejects(stored().approve(first, actor), changed);
  assert.deepEqual((await stored().list()).items, [second]);
  assert.equal((await db.query("SELECT 1 FROM scan_connectors")).rows.length, 2, "the old version stays on record");
});

test("a wrong hash, an edited record or a new interpreter makes the approval stale", async () => {
  const draft = await stored().draft("atlas");
  await assert.rejects(stored().approve({ id: draft.id, hash: "0".repeat(64) }, actor), changed);
  await assert.rejects(stored().approve({ id: crypto.randomUUID(), hash: draft.hash }, actor), { code: "NOT_FOUND" });
  await stored().approve(draft, actor);

  const upgraded = stored({ interpreter: "2" });
  await assert.rejects(upgraded.scan(draft), changed);
  const [shown] = (await upgraded.list()).items;
  assert.equal(shown?.approved, false);
  assert.ok(shown?.tests.some(check => !check.passed), "the screen offers a new draft");

  await db.exec(`UPDATE scan_connectors SET record=jsonb_set(record,'{draft,access,account}','"id"')`);
  await assert.rejects(stored().scan(draft), changed);
  assert.equal((await stored().list()).items[0]?.approved, false);
});

test("changed fields, permissions or a removed route stop approval and scanning before any read", async () => {
  const [accounts, grants] = ATLAS_EXAMPLE_ROUTES as [Route, Route];
  for (const offered of [
    [accounts, { ...grants, permission: "atlas:grants:write" }],
    [accounts, { ...grants, fields: [...grants.fields, "role"] }],
    [accounts],
  ]) {
    const { calls, open } = fake({ search: async () => offered });
    const draft = await stored().draft("atlas");
    await assert.rejects(stored({ open }).approve(draft, actor), changed);
    await stored().approve(draft, actor);
    await assert.rejects(stored({ open }).scan(draft), changed);
    assert.equal(calls.read, 0);
  }
});

test("a version replaced during a scan does not receive the result", async () => {
  const draft = await stored().draft("atlas");
  await stored().approve(draft, actor);
  const reader = simulatedSource().reader;
  let replaced = false;
  const { open } = fake({ reader: { async read(route, page) {
    if (!replaced) { replaced = true; await stored().draft("atlas"); }
    return reader.read(route, page);
  } } });
  await assert.rejects(stored({ open }).scan(draft), changed);
  const { rows } = await db.query("SELECT 1 FROM scan_connectors WHERE record->'result' <> 'null'::jsonb");
  assert.equal(rows.length, 0);
});

test("a draft with failed checks can never be approved", async () => {
  const draft = await stored().draft("atlas");
  await db.exec(`UPDATE scan_connectors SET record=jsonb_set(record,'{tests,0,passed}','false')`);
  await assert.rejects(stored().approve(draft, actor), refused);
  const bad = (change: Partial<Draft["access"]>) => fake({ draft: async () => ({ ...ATLAS_EXAMPLE_DRAFT, access: { ...ATLAS_EXAMPLE_DRAFT.access, ...change } }) });
  await assert.rejects(stored({ open: bad({ routeId: "atlas:get:/invented" }).open }).draft("atlas"), refused);
  const failed = await stored({ open: bad({ account: "invented" }).open }).draft("atlas");
  assert.deepEqual(failed.tests, [{ name: "schema-mapping", passed: false }]);
  await assert.rejects(stored().approve(failed, actor), refused);
});

test("a failed read is saved as incomplete with a gap, never as no access", async () => {
  const draft = await stored().draft("atlas");
  await stored().approve(draft, actor);
  const { open } = fake({ reader: { read: async () => { throw new Error("secret-token timed out"); } } });
  const { result } = await stored({ open }).scan(draft);
  assert.equal(result?.complete, false);
  assert.equal(result?.gaps.length, 2);
  assert.doesNotMatch(JSON.stringify(result), /secret-token/);
});

test("an unreachable service or an unknown sample gives a plain error and saves nothing", async () => {
  const { calls, open } = fake({ search: async () => { throw new Error("secret-token refused"); } });
  await assert.rejects(stored({ open }).draft("atlas"), (error: AppError) => error.code === "INVALID_STATE" && !error.message.includes("secret-token"));
  await assert.rejects(stored({ open: fake({ search: async () => [] }).open }).draft("atlas"), refused);
  await assert.rejects(stored().draft("miro"), { code: "INVALID_INPUT", message: /Type Atlas/ });
  assert.equal(calls.draft, 0);
  assert.equal(calls.closed, 1);
  assert.deepEqual((await stored().list()).items, []);
});

test("live and simulated versions never mix, in Postgres or in memory", async () => {
  const memory: ConnectorRow[] = [];
  for (const setup of [{ db: pool }, { db: null, memory }]) {
    const simulated = stored(setup), live = stored({ ...setup, simulated: false });
    const draft = await simulated.draft("atlas");
    assert.deepEqual(await live.list(), { items: [], simulated: false });
    await assert.rejects(live.approve(draft, actor), { code: "NOT_FOUND" });
    await assert.rejects(live.scan(draft), { code: "NOT_FOUND" });
    const other = await live.draft("atlas");
    assert.equal(other.simulated, false);
    assert.notEqual(other.hash, draft.hash, "the mode is part of the approved version");
    assert.deepEqual((await simulated.list()).items, [draft]);
  }
  assert.throws(() => connectorService({ DATA_MODE: "fixture", PROVIDER_MODE: "live", NODE_ENV: "test" }), refused);
});

test("the digest covers every approved part and ignores key order", () => {
  const base = { service: "atlas", simulated: true, routes: [...ATLAS_EXAMPLE_ROUTES], draft: ATLAS_EXAMPLE_DRAFT, interpreter: "1" };
  const [accounts, grants] = base.routes as [Route, Route];
  const digests = [
    base, { ...base, service: "miro" }, { ...base, simulated: false }, { ...base, interpreter: "2" },
    { ...base, routes: [accounts, { ...grants, permission: "other" }] },
    { ...base, routes: [accounts, { ...grants, fields: [...grants.fields, "x"] }] },
    { ...base, routes: [accounts, { ...grants, path: "/other" }] },
    { ...base, draft: { ...base.draft, accounts: { ...base.draft.accounts, id: "nextPage" } } },
  ].map(connectorDigest);
  assert.equal(new Set(digests).size, digests.length);
  const reordered = base.routes.map(r => Object.fromEntries(Object.entries(r).reverse()) as Route);
  assert.equal(connectorDigest({ ...base, routes: reordered }), digests[0]);
});

test("two people drafting at once leave one usable version", async () => {
  const drafts = await Promise.all([stored().draft("atlas"), stored().draft("atlas")]);
  const { items } = await stored().list();
  assert.equal(items.length, 1);
  const older = drafts.find(draft => draft.id !== items[0]!.id)!;
  await assert.rejects(stored().approve(older, actor), changed);
  connectorSchema.parse(await stored().approve(items[0]!, actor));
});
