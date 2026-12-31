import assert from "node:assert/strict";
import { test } from "node:test";
import { ProviderReadError, type ProviderAdapter } from "../../src/core/contracts";
import { runLiveCheck } from "../../scripts/live-check";

function makeAdapter(over: Partial<ProviderAdapter> & { provider: ProviderAdapter["provider"] }): ProviderAdapter {
  return {
    async checkConnection() {
      return { connectedUserId: "admin", connectedLabel: "Admin", isAdmin: true };
    },
    async findPerson() {
      return [];
    },
    async discover() {
      return [];
    },
    async observe() {
      return { kind: "inconclusive", reason: "unused" };
    },
    async apply() {
      throw new Error("live-check must never write");
    },
    ...over,
  };
}

test("live-check handles partial adapters, warns on non-admin and self-leaver, and never writes", async () => {
  const lines: string[] = [];
  const result = await runLiveCheck(
    {
      github: makeAdapter({
        provider: "github",
        checkConnection: async () => ({ connectedUserId: "user-1", connectedLabel: "user-1", isAdmin: false }),
        discover: async () => [
          {
            kind: "deploy_key",
            externalId: "99",
            label: "Deploy key: test",
            ownership: "unknown",
            originalOwner: null,
            lastUsedAt: null,
            warnings: [],
            blocker: null,
            target: { actionId: "GH3", params: { owner: "acme", repo: "app", keyId: "99" } },
          },
        ],
      }),
      clerk: makeAdapter({
        provider: "clerk",
        checkConnection: async () => {
          throw new ProviderReadError("clerk", "reconnect");
        },
      }),
    },
    { github: "user-1", clerk: "user_abc" },
    (line) => lines.push(line),
  );

  assert.deepEqual(result, { ok: false, checked: 2, failed: 1, skipped: 1, warnings: 2 });
  assert.ok(lines.some((l) => l.includes("WARN  github  connected account is not an admin")));
  assert.ok(lines.some((l) => l.includes("WARN  github  test leaver matches the connected admin")));
  assert.ok(lines.some((l) => l.includes("FAIL  clerk  reason=reconnect")));
  assert.ok(lines.some((l) => l.includes("SKIP  asana")));
});
