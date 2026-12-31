import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

type Service = {
  command?: string[];
  environment?: Record<string, string>;
  ports?: { host_ip?: string; published?: string; target?: number }[];
  depends_on?: Record<string, { condition: string }>;
  healthcheck?: { test: string[] };
  restart?: string;
};

// Docker reads the file without starting anything. .env.example keeps any local .env out of the test.
const config = spawnSync("docker", ["compose", "--env-file", ".env.example", "config", "--format", "json"], { encoding: "utf8" });
const skip = config.status === 0 ? false : "Docker Compose is not available";
const services = (): Record<"db" | "migrate" | "web" | "worker", Service> => JSON.parse(config.stdout).services;

test("one command runs the database, migration, web app and worker", { skip }, () => {
  assert.deepEqual(Object.keys(services()).sort(), ["db", "migrate", "web", "worker"]);
});

test("the app is simulated, needs no account and listens on this computer only", { skip }, () => {
  const { web, worker, db, migrate } = services();
  for (const service of [web, worker]) {
    assert.equal(service.environment?.DATA_MODE, "database");
    assert.equal(service.environment?.PROVIDER_MODE, "simulated");
    assert.match(service.environment?.DATABASE_URL ?? "", /@db:5432\//);
  }
  assert.equal(web.environment?.AUTH_MODE, "dev");
  assert.equal(web.environment?.ADMIN_EMAILS, "admin@example.com");
  assert.deepEqual(web.ports?.map((p) => [p.host_ip, p.published, p.target]), [["127.0.0.1", "3000", 3000]]);
  for (const service of [db, migrate, worker]) assert.equal(service.ports, undefined);
  assert.equal(worker.environment?.FAULT, "", "a copied .env.example must not inject a fault");
});

test("startup waits for a healthy database and a finished migration", { skip }, () => {
  const { db, migrate, web, worker } = services();
  assert.ok(db.healthcheck?.test.join(" ").includes("pg_isready -h 127.0.0.1"));
  assert.equal(migrate.depends_on?.db?.condition, "service_healthy");
  for (const service of [web, worker]) assert.equal(service.depends_on?.migrate?.condition, "service_completed_successfully");
});

test("the worker restarts by itself and the web app does not depend on it", { skip }, () => {
  const { web, worker } = services();
  assert.equal(worker.restart, "unless-stopped");
  assert.equal(web.depends_on?.worker, undefined);
});

test("no secret can reach the image", () => {
  const ignore = readFileSync(".dockerignore", "utf8").split(/\r?\n/).filter((line) => line && !line.startsWith("#"));
  assert.equal(ignore[0], "*", "everything is left out unless listed");
  const allowed = ignore.filter((line) => line.startsWith("!")).map((line) => line.slice(1));
  for (const name of allowed) assert.doesNotMatch(name, /env|pem|key|\*/);
  for (const rule of ["**/.env*", "**/*.env", "**/*.pem", "**/demo_key*"]) assert.ok(ignore.includes(rule), rule);
  const dockerfile = readFileSync("Dockerfile", "utf8");
  assert.doesNotMatch(dockerfile, /KEY|SECRET|TOKEN|PASSWORD|\.env/i);
  assert.match(dockerfile, /^USER node$/m);
});

test("the demo's address may load the dev server's scripts, so buttons work", () => {
  assert.match(readFileSync("next.config.mjs", "utf8"), /allowedDevOrigins: \["127\.0\.0\.1"\]/);
});
