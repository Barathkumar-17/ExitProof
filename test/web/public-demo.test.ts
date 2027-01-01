import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { requireAdmin } from "../../src/web/auth";
import { refuseUploads, requireSamplePeople } from "../../src/web/public-demo";

const noClerk = async () => { throw new Error("Clerk must not be called"); };
const demo = { AUTH_MODE: "demo", PROVIDER_MODE: "simulated", NODE_ENV: "production" };
const leaver = { name: "Sample Leaver", email: "leaver@example.com", githubUsername: "leaver-gh" };
const successor = { name: "Sample Successor", email: "successor@example.com", githubUsername: "successor-gh" };

test("demo mode lets a visitor in only when nothing real can be reached", async () => {
  assert.deepEqual(await requireAdmin(demo, noClerk), { email: "visitor@example.com" });
  for (const env of [{ ...demo, PROVIDER_MODE: "live" }, { AUTH_MODE: "demo" }, { ...demo, PRODUCK_API_KEY: "pk_test" }]) {
    await assert.rejects(requireAdmin(env, noClerk), { code: "FORBIDDEN" });
  }
});

test("a public demo stores only the sample people", () => {
  requireSamplePeople({ leaver, successor }, demo);
  for (const other of [{ ...leaver, name: "A Real Person" }, { ...leaver, email: "real@company.com" }, { ...leaver, githubUsername: "someone" }]) {
    assert.throws(() => requireSamplePeople({ leaver: other, successor }, demo), { code: "INVALID_INPUT" });
  }
  assert.throws(() => refuseUploads(demo), { code: "FORBIDDEN" });
  requireSamplePeople({ leaver: { ...leaver, name: "Anyone" }, successor }, { AUTH_MODE: "dev" });
  refuseUploads({ AUTH_MODE: "dev" });
});

test("the Render blueprint hosts the demo with simulated services and no keys", () => {
  const yaml = readFileSync("render.yaml", "utf8");
  assert.match(yaml, /key: AUTH_MODE\s+value: demo/);
  assert.match(yaml, /key: PROVIDER_MODE\s+value: simulated/);
  assert.doesNotMatch(yaml, /_KEY\b|SECRET|TOKEN/);
});
