import { PGlite } from "@electric-sql/pglite";
import { migrate } from "../../src/db/migrate";
import type { Database } from "../../src/db/pool";

export async function createTestDb() {
  const db = new PGlite();
  // PGlite has one session. Serialize whole transactions just like a pool of size one.
  let available = Promise.resolve();
  const pool: Database = {
    async connect() {
      const prior = available;
      let release!: () => void;
      available = new Promise<void>(resolve => { release = resolve; });
      await prior;
      return {
        async query(sql, params) {
          if (params) return db.query<Record<string, unknown>>(sql, params);
          const results = await db.exec(sql);
          return { rows: results.at(-1)?.rows ?? [] };
        },
        release,
      };
    },
  };
  await migrate(pool);
  return { db, pool };
}
