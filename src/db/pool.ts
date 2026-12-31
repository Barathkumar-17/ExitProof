import { Pool } from "pg";

export function createPool(connectionString = process.env.DATABASE_URL) {
  return new Pool({ connectionString });
}

export interface SqlClient {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export interface Database {
  connect(): Promise<SqlClient & { release(discard?: boolean): void }>;
}

export async function transaction<T>(db: Database, work: (tx: SqlClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
