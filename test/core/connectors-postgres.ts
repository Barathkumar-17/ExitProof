// Checks the connector lock across real PostgreSQL sessions, which PGlite cannot. Needs Docker.
// Run: npx tsx test/core/connectors-postgres.ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { Pool } from "pg";
import { z } from "zod";
import { migrate } from "../../src/db/migrate";
import { Connectors, simulatedSource } from "../../src/services/connectors";

const ROUNDS = 50;

async function round(db: Pool, number: number) {
  const service = () => new Connectors({ db, simulated: true, open: simulatedSource });
  const drafts = await Promise.all([service().draft("atlas"), service().draft("atlas"), service().draft("atlas")]);
  const [latest] = (await service().list()).items;
  for (const older of drafts.filter(d => d.id !== latest!.id)) {
    await assert.rejects(service().approve(older, { email: "admin@example.com" }), { code: "PLAN_CHANGED" }, `round ${number}: only the latest`);
  }

  // Two admins approve at once. One is saved, and neither they nor a later repeat replaces it.
  const approver = async () => (await db.query<{ approved_by: string; approved_at: Date }>(
    "SELECT approved_by, approved_at FROM scan_connectors WHERE id=$1", [latest!.id])).rows[0]!;
  await Promise.all(["first", "second"].map(name => service().approve(latest!, { email: `${name}@example.com` })));
  const saved = await approver();
  assert.match(saved.approved_by, /^(first|second)@/, `round ${number}`);
  await service().approve(latest!, { email: "third@example.com" });
  assert.deepEqual(await approver(), saved, `round ${number}: the first approval is kept`);

  // A scan racing a new draft either saves before it or saves nothing. The new version starts clean.
  const [scan, next] = await Promise.allSettled([service().scan(latest!), service().draft("atlas")]);
  assert.equal(next.status, "fulfilled", `round ${number}`);
  if (scan.status === "rejected") assert.equal((scan.reason as { code?: string }).code, "PLAN_CHANGED", `round ${number}`);
  const [current] = (await service().list()).items;
  assert.deepEqual([current!.approved, current!.result], [false, null], `round ${number}: nothing is carried over`);
}

function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8", timeout: 120_000 }).trim();
}

async function run() {
  const start = performance.now();
  // No external database URL, bind mount, persistent data or real credentials.
  const container = z.string().regex(/^[a-f0-9]{64}$/).parse(docker("run", "-d", "--rm",
    "--publish", "127.0.0.1::5432", "--env", "POSTGRES_HOST_AUTH_METHOD=trust", "postgres:17"));
  try {
    const port = z.coerce.number().int().positive().parse(docker("port", container, "5432/tcp").split(":")[1]);
    for (let i = 0; ; i++) {
      if (i === 60) throw new Error("Temporary PostgreSQL did not start");
      try { docker("exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"); break; }
      catch { await wait(250); }
    }
    const db = new Pool({ host: "127.0.0.1", port, user: "postgres", database: "postgres", ssl: false, max: 6 });
    try {
      await Promise.all([migrate(db), migrate(db), migrate(db)]);
      assert.equal((await db.query("SELECT 1 FROM schema_updates WHERE version='006-connectors'")).rowCount, 1);
      // The database itself refuses any change to a saved approval, so an overwrite cannot pass unseen.
      await db.query(`CREATE FUNCTION keep_approval() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'approval overwritten'; END; $$;
        CREATE TRIGGER keep_approval BEFORE UPDATE ON scan_connectors FOR EACH ROW
        WHEN (OLD.approved_at IS NOT NULL AND (NEW.approved_at IS DISTINCT FROM OLD.approved_at
          OR NEW.approved_by IS DISTINCT FROM OLD.approved_by)) EXECUTE FUNCTION keep_approval()`);
      for (let number = 1; number <= ROUNDS; number++) await round(db, number);
    } finally { await db.end(); }
  } finally { docker("rm", "-f", "-v", container); }
  console.log(`PostgreSQL 17: ${ROUNDS}/${ROUNDS} connector rounds passed in ${Math.round(performance.now() - start)} ms`);
}

await run();
