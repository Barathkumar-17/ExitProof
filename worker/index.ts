import { z } from "zod";
import { createPool } from "../src/db/pool";
import { Worker } from "../src/execution/worker";
import { createLiveAdapters } from "../src/providers";
import { parseFault } from "../src/simulator/faults";

const mode = z.enum(["simulated", "live"]).parse(process.env.PROVIDER_MODE ?? "simulated");
const fault = parseFault(process.env.FAULT);
const shutdown = new AbortController();
process.on("SIGTERM", () => shutdown.abort());
process.on("SIGINT", () => shutdown.abort());

const pool = createPool();
try {
  const worker = new Worker(pool, { mode, fault, live: createLiveAdapters });
  await worker.run(shutdown.signal);
} finally {
  await pool.end();
}
