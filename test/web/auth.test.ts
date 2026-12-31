import assert from "node:assert/strict";
import { test } from "node:test";
import { requireAdmin } from "../../src/web/auth";

const session = (email: string | null) => async () => email;
const clerk = { AUTH_MODE: "clerk", ADMIN_EMAILS: "admin@example.com, Second@Example.com" };

test("dev mode signs in the first listed admin without Clerk", async () => {
  const noClerk = async () => { throw new Error("Clerk must not be called in dev mode"); };
  assert.deepEqual(await requireAdmin({ AUTH_MODE: "dev", ADMIN_EMAILS: "admin@example.com" }, noClerk), { email: "admin@example.com" });
});

test("dev mode is refused in production", async () => {
  await assert.rejects(requireAdmin({ AUTH_MODE: "dev", ADMIN_EMAILS: "admin@example.com", NODE_ENV: "production" }, session(null)), { code: "FORBIDDEN" });
});

test("a missing or unknown AUTH_MODE is refused", async () => {
  for (const AUTH_MODE of [undefined, "", "none"]) {
    await assert.rejects(requireAdmin({ AUTH_MODE, ADMIN_EMAILS: "admin@example.com" }, session("admin@example.com")), { code: "FORBIDDEN" });
  }
});

test("clerk mode needs a session", async () => {
  await assert.rejects(requireAdmin(clerk, session(null)), { code: "UNAUTHENTICATED" });
});

test("clerk mode admits only listed emails, ignoring case", async () => {
  assert.deepEqual(await requireAdmin(clerk, session("second@example.com")), { email: "second@example.com" });
  await assert.rejects(requireAdmin(clerk, session("leaver@example.com")), { code: "FORBIDDEN" });
  await assert.rejects(requireAdmin(clerk, session("")), { code: "FORBIDDEN" });
});

test("an empty admin list admits nobody", async () => {
  for (const AUTH_MODE of ["dev", "clerk"]) {
    await assert.rejects(requireAdmin({ AUTH_MODE, ADMIN_EMAILS: " , " }, session("admin@example.com")), { code: "FORBIDDEN" });
  }
});
