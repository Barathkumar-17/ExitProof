import assert from "node:assert/strict";
import { test } from "node:test";
import { assertAllowedTarget, runDemoReset, type ResetConfig } from "../../scripts/demo-reset";
import type { RouterClient, RouterRequest, RouterResponse } from "../../src/router";

const baseConfig: ResetConfig = {
  githubOwner: "ExitProof-Bowsii",
  githubRepo: "exitproof-demo",
  githubLeaver: "navin-test",
  githubSuccessor: "bowsii",
  githubIssueNumbers: ["1", "2"],
  clerkUserId: "user_test123",
  asanaTaskGids: ["1001", "1002"],
  asanaLeaverGid: "2001",
  allowedGithubOwners: ["ExitProof-Bowsii"],
  allowedClerkUserIds: ["user_test123"],
  allowedAsanaTaskGids: ["1001", "1002"],
};

function makeFakeRouter() {
  const calls: RouterRequest[] = [];
  const router: RouterClient = {
    async call<T = unknown>(req: RouterRequest): Promise<RouterResponse<T>> {
      calls.push(req);
      return { status: 200, data: { ok: true } as T };
    },
  };
  return { router, calls };
}

test("demo reset refuses targets outside the allowlist", () => {
  assert.throws(() => assertAllowedTarget({ ...baseConfig, githubOwner: "some-prod-org" }));
  assert.throws(() => assertAllowedTarget({ ...baseConfig, clerkUserId: "user_prod999" }));
  assert.throws(() => assertAllowedTarget({ ...baseConfig, asanaTaskGids: ["9999"] }));
  assert.throws(() => assertAllowedTarget({ ...baseConfig, githubSuccessor: "navin-test" }));
  assert.throws(() => assertAllowedTarget({ ...baseConfig, asanaLeaverGid: undefined }));
});

test("demo reset makes zero writes when confirmation does not match", async () => {
  const { router, calls } = makeFakeRouter();
  const logs: string[] = [];
  const result = await runDemoReset(router, baseConfig, {
    log: (line) => logs.push(line),
    prompt: async () => "nope",
  });
  assert.deepEqual(result, { executed: 0, cancelled: true });
  assert.equal(calls.length, 0);
  assert.ok(logs.some((l) => l.includes("Re-invite")));
  assert.ok(logs.some((l) => l.includes("Admin role")));
});

test("demo reset executes Clerk unban, GitHub issue handover, and Asana task restore after confirmation", async () => {
  const { router, calls } = makeFakeRouter();
  const logs: string[] = [];
  const result = await runDemoReset(router, baseConfig, {
    log: (line) => logs.push(line),
    prompt: async () => "RESET ExitProof-Bowsii/exitproof-demo",
  });

  assert.deepEqual(result, { executed: 5, cancelled: false });
  assert.deepEqual(
    calls.map((c) => c.route),
    [
      "clerk.user.unban",
      "github.issue.assign",
      "github.issue.unassign",
      "github.issue.assign",
      "github.issue.unassign",
      "asana.task.update",
      "asana.task.update",
    ],
  );
  assert.deepEqual(calls[0]?.pathParams, { user_id: "user_test123" });
  assert.deepEqual(calls[5]?.body, { data: { assignee: "2001" } });
});
