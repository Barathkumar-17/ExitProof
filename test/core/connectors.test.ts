import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, beforeEach, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { PGlite } from "@electric-sql/pglite";
import type { Draft, Route } from "../../src/core/connector";
import { migrate } from "../../src/db/migrate";
import type { Database } from "../../src/db/pool";
import { ATLAS_EXAMPLE_DRAFT, ATLAS_EXAMPLE_ROUTES, type ConnectorReader } from "../../src/providers";
import { Connectors, simulatedSource, type ConnectorRow, type ConnectorSource } from "../../src/services/connectors";
import { createTestDb } from "./test-db";

const { db, pool } = await createTestDb();
after(() => db.close());
beforeEach(() => db.exec("TRUNCATE scan_connectors").then(() => undefined));

const actor = { email: "admin@example.com" }, other = { email: "second@example.com" };
const changed = { code: "PLAN_CHANGED" };
const stored = (more: Partial<ConstructorParameters<typeof Connectors>[0]> = {}) =>
  new Connectors({ db: pool, simulated: true, open: simulatedSource, ...more });
const using = (change: Partial<ConnectorSource>) => () => ({ ...simulatedSource(), ...change });
/** Both places a version can be kept. Each call gives an empty store. */
const stores = () => [
  ["database", { db: pool }], ["memory", { db: null, memory: [] as ConnectorRow[] }],
] as const;

/** A second service with the same shape as the atlas sample. */
const rename = (id: string) => id.replace("atlas", "miro");
const miroRoutes: Route[] = ATLAS_EXAMPLE_ROUTES.map(r => ({ ...r, service: "miro", routeId: rename(r.routeId) }));
const miroDraft: Draft = { ...ATLAS_EXAMPLE_DRAFT,
  accounts: { ...ATLAS_EXAMPLE_DRAFT.accounts, routeId: rename(ATLAS_EXAMPLE_DRAFT.accounts.routeId) },
  access: { ...ATLAS_EXAMPLE_DRAFT.access, routeId: rename(ATLAS_EXAMPLE_DRAFT.access.routeId) },
};
const bothServices = using({
  search: async service => service === "miro" ? miroRoutes : [...ATLAS_EXAMPLE_ROUTES],
  draft: async service => service === "miro" ? miroDraft : ATLAS_EXAMPLE_DRAFT,
});

test("one service's draft, approval and replacement never touch another", async () => {
  for (const [name, setup] of stores()) {
    const service = stored({ ...setup, open: bothServices });
    const atlas = await service.draft("atlas"), miro = await service.draft("miro");
    await service.approve(atlas, actor);
    await assert.rejects(service.scan(miro), { code: "INVALID_STATE" }, name);
    await assert.rejects(service.approve({ id: miro.id, hash: atlas.hash }, actor), changed, name);
    await service.draft("miro");
    const kept = (await service.list()).items.find(item => item.service === "atlas");
    assert.deepEqual([kept?.id, kept?.approved], [atlas.id, true], name);
  }
});

test("two approvals at once keep one approver", async () => {
  for (const [name, setup] of stores()) {
    const service = stored(setup);
    const draft = await service.draft("atlas");
    const saved: (string | null)[] = [];
    await Promise.all([service.approve(draft, actor), service.approve(draft, other)]);
    if (setup.db) {
      const { rows } = await db.query<{ approved_by: string }>("SELECT approved_by FROM scan_connectors");
      saved.push(...rows.map(row => row.approved_by));
    } else saved.push(...setup.memory.map(row => row.approved_by));
    assert.equal(saved.length, 1, name);
    assert.equal(saved[0], actor.email, `${name}: the first request is kept`);
    // A later repeat cannot replace them either.
    await service.approve(draft, { email: "third@example.com" });
    const now = setup.db
      ? (await db.query<{ approved_by: string }>("SELECT approved_by FROM scan_connectors")).rows[0]!.approved_by
      : setup.memory[0]!.approved_by;
    assert.equal(now, saved[0], name);
  }
});

test("a scan that started earlier cannot overwrite a newer result", async () => {
  for (const [name, setup] of stores()) {
    const draft = await stored(setup).draft("atlas");
    await stored(setup).approve(draft, actor);
    let release!: () => void, reading!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const started = new Promise<void>(resolve => { reading = resolve; });
    const full = simulatedSource().reader;
    const slow: ConnectorReader = { async read(route, page) { reading(); await held; return full.read(route, page); } };
    // By the time of the second scan, every grant is gone.
    const newer: ConnectorReader = { async read(route, page) {
      return route.path === "/grants" ? { status: 200, truncated: false, body: { grants: [], nextPage: null } } : full.read(route, page);
    } };
    const first = stored({ ...setup, open: using({ reader: slow }) }).scan(draft);
    await started;
    await wait(5);
    const second = await stored({ ...setup, open: using({ reader: newer }) }).scan(draft);
    release();
    const late = await first;
    assert.deepEqual(second.result?.access, [], name);
    assert.deepEqual(late, second, `${name}: the late scan reports what is saved`);
    assert.deepEqual((await stored(setup).list()).items, [second], name);
    const third = await stored(setup).scan(draft);
    assert.equal(third.result?.access.length, 2, `${name}: a scan started afterwards is saved`);
  }
});

test("an approval and its result survive a restart and repeated migrations", async () => {
  const draft = await stored().draft("atlas");
  await stored().approve(draft, actor);
  const scanned = await stored().scan(draft);
  await Promise.all([migrate(pool), migrate(pool)]);
  assert.deepEqual(await stored().list(), { items: [scanned], simulated: true });
  assert.equal((await stored().scan(draft)).approved, true);
});

test("a populated first-release database gains connectors and keeps its rows", async () => {
  const old = new PGlite();
  try {
    await old.exec(readFileSync(new URL("../../src/db/schema.sql", import.meta.url), "utf8"));
    const person = { name: "P", githubLogin: "p", clerkUserId: "user_p", asanaUserId: "1" };
    await old.query("INSERT INTO cases(id,status,leaver,successor,created_by) VALUES ($1,'draft',$2,$2,'a@example.com')",
      [crypto.randomUUID(), JSON.stringify(person)]);
    const upgraded: Database = { async connect() { return {
      async query(sql, params) {
        if (params) return old.query<Record<string, unknown>>(sql, params);
        return { rows: (await old.exec(sql)).at(-1)?.rows as Record<string, unknown>[] ?? [] };
      },
      release() {},
    }; } };
    await migrate(upgraded);
    await migrate(upgraded);
    assert.equal((await old.query("SELECT 1 FROM cases")).rows.length, 1);
    const service = stored({ db: upgraded });
    assert.equal((await service.approve(await service.draft("atlas"), actor)).approved, true);
  } finally { await old.close(); }
});
