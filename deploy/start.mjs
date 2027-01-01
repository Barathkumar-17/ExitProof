// Runs the migration, then the web server and the worker in one container.
// For hosts whose free plan has one service and no background worker.
import { spawn } from "node:child_process";

const env = { ...process.env, HOSTNAME: "0.0.0.0", PORT: process.env.PORT ?? "3000" };
const run = (args) => spawn(process.execPath, args, { stdio: "inherit", env });
const exit = (child) => new Promise((resolve) => child.on("exit", (code) => resolve(code ?? 1)));

const migrated = await exit(run(["--import", "tsx", "src/db/migrate.ts"]));
if (migrated !== 0) process.exit(migrated);

const children = [run([".next/standalone/server.js"]), run(["--import", "tsx", "worker/index.ts"])];
let stopping = false;
const stop = () => { stopping = true; for (const child of children) child.kill("SIGTERM"); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

// If either one stops, stop the other, so the host restarts the whole service.
const first = await Promise.race(children.map(exit));
const wasAsked = stopping;
stop();
await Promise.all(children.map((child) => (child.exitCode === null && child.signalCode === null ? exit(child) : null)));
process.exit(wasAsked ? 0 : first || 1);
