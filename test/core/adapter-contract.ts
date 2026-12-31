// Run against every adapter: simulated now, live adapters with a fake router later.
import assert from "node:assert/strict";
import { test } from "node:test";
import { actions, targetSchema, type ProviderAdapter } from "../../src/core/contracts";

export function adapterContract(name: string, make: () => ProviderAdapter, input: { leaverId: string; successorId: string }) {
  test(`${name}: discovery is read-only, typed and belongs to this service`, async () => {
    const adapter = make();
    const first = await adapter.discover(input);
    assert.ok(first.length > 0);
    assert.deepEqual(await adapter.discover(input), first);
    assert.equal(new Set(first.map((i) => `${i.kind}:${i.externalId}`)).size, first.length);
    for (const item of first) {
      targetSchema.parse(item.target);
      assert.equal(actions[item.target.actionId].provider, adapter.provider);
      assert.equal((await adapter.observe(item.target)).kind, "not_at_target");
    }
  });
  test(`${name}: an accepted write is visible to a fresh read`, async () => {
    const adapter = make();
    for (const item of await adapter.discover(input)) {
      assert.equal((await adapter.apply(item.target)).kind, "accepted");
      assert.equal((await adapter.observe(item.target)).kind, "at_target");
    }
  });
}
