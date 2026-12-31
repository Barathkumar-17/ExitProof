import assert from "node:assert/strict";
import { test } from "node:test";
import { exercise, runSeed, shortest } from "./seed-runner";

test("200 seeded interleavings preserve execution and evidence invariants", async () => {
  for (let seed = 1; seed <= 200; seed++) await runSeed(seed);
});
test("seed replay is deterministic and reduction finds the shortest failing subsequence", async () => {
  assert.deepEqual(await runSeed(47), await runSeed(47));
  assert.deepEqual(await shortest([1, 2, 3, 4], async xs => xs.includes(3) || xs.length >= 2), [3]);
});
test("a stale read on reclaim after a lost response never repeats the effect", async () => {
  await exercise(47, [{ fault: "lost_response", pick: 0 }, { fault: "stale_read", pick: 0 }]);
});
