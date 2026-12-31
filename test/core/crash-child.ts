import { z } from "zod";
import type { Database, SqlClient } from "../../src/db/pool";
import { Worker, parseLeaseSeconds } from "../../src/execution/worker";
import { parseFault } from "../../src/simulator/faults";

const response = z.object({ id: z.int(), rows: z.array(z.record(z.string(), z.unknown())) });
type Result = Awaited<ReturnType<SqlClient["query"]>>;
const requests = new Map<number, (result: Result) => void>();
let nextId = 0;
process.on("message", (message: unknown) => {
  const { id, rows } = response.parse(message);
  const resolve = requests.get(id);
  if (!resolve) throw new Error("Unexpected query reply");
  requests.delete(id);
  resolve({ rows });
});

const db: Database = {
  async connect() {
    return {
      query(sql, params) {
        return new Promise<Result>(resolve => {
          const id = ++nextId;
          requests.set(id, resolve);
          process.send!({ id, sql, params });
        });
      },
      release() { /* The parent owns the connection across transactions. */ },
    };
  },
};

const fault = parseFault("crash_after_write:" + process.argv[2]);
if (!fault) throw new Error("Missing crash action");
const leaseSeconds = parseLeaseSeconds(process.argv[3]);
const worker = new Worker(db, { mode: "simulated", fault, leaseSeconds, crash: () => process.exit(86) });
while (await worker.tick()) { /* Run until the targeted write exits the process. */ }
throw new Error("Worker became idle before the targeted write");
