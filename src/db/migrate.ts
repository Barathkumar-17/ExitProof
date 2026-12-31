import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createPool, transaction, type Database } from "./pool";

export async function migrate(db: Database) {
  const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
  await transaction(db, async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('exitproof.schema'))");
    const { rows } = await tx.query("SELECT to_regclass('cases') IS NOT NULL AS installed");
    if (!rows[0]?.installed) await tx.query(schema);
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const pool = createPool();
  try {
    await migrate(pool);
  } catch {
    console.error("Database migration failed. Check the database connection and schema.");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
