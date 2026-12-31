import { fork } from "node:child_process";
import { once } from "node:events";
import { z } from "zod";
import type { ActionId } from "../../src/core/contracts";
import type { Database } from "../../src/db/pool";

const request = z.object({
  id: z.int(), sql: z.string(), params: z.array(z.unknown()).optional(),
});

// Keep the embedded database alive when the worker dies. Only SQL crosses IPC.
export async function crashWorker(pool: Database, actionId: ActionId, leaseSeconds?: string): Promise<void> {
  const client = await pool.connect();
  let pending = Promise.resolve();
  let failed = true;
  try {
    const args = leaseSeconds === undefined ? [actionId] : [actionId, leaseSeconds];
    const child = fork(new URL("./crash-child.ts", import.meta.url), args, {
      execArgv: ["--import", "tsx"],
      serialization: "advanced",
      env: { ...process.env, PROVIDER_MODE: "simulated" },
      timeout: 15_000,
    });
    let failure: unknown;
    child.on("message", (message: unknown) => {
      pending = pending.then(async () => {
        const { id, sql, params } = request.parse(message);
        const { rows } = await client.query(sql, params);
        if (child.connected) child.send({ id, rows });
      }).catch((error: unknown) => {
        failure = error;
        child.kill();
      });
    });
    const [code, signal] = await once(child, "exit");
    await pending;
    if (failure) throw failure;
    if (code !== 86) throw new Error(`Expected crash after ${actionId}, got ${signal ?? code}`);
    failed = false;
  } finally {
    await pending;
    client.release(failed);
  }
}
