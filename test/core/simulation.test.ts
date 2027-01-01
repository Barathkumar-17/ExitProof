import assert from "node:assert/strict";
import { test } from "node:test";
import { predict } from "../../src/core/simulation";
import { simulationSchema, type Choice } from "../../src/core/prediction";
import { FixtureCaseService, sampleCase } from "../../src/services/fixture-service";

function outcome(choice: Choice, itemId: string) {
  return choice.outcomes.find(item => item.itemId === itemId)?.prediction;
}

test("simulation is deterministic and keeps key choices independent of account removal", async () => {
  const view = await new FixtureCaseService().createPlan("case-1", ["i2"]);
  const original = structuredClone(view);
  const result = simulationSchema.parse(predict(view, "snapshot"));
  assert.deepEqual(view, original);
  assert.deepEqual(predict(view, "snapshot"), result);
  assert.equal(result.planHash, view.plan!.hash);
  assert.equal(result.snapshot, "snapshot");
  const current = result.choices[0]!;
  assert.equal(outcome(current, "i1"), "closed");
  assert.equal(outcome(current, "i2"), "closed");
  assert.equal(outcome(current, "i3"), "unknown");
  assert.equal(outcome(current, "i4"), "transferred");
  assert.equal(outcome(current, "i7"), "transferred");
  assert.match(current.risks.join(" "), /recently/);
  assert.ok(result.gaps.some(gap => gap.includes("legacy-server")));
  assert.equal(outcome(result.choices[1]!, "i2"), "remaining");
  assert.equal(outcome(result.choices[2]!, "i3"), "closed");
  assert.deepEqual(result.suggestedIds, ["i2"]);
  assert.deepEqual(result.choices[3]!.selectedKeyIds, result.suggestedIds);
});

test("simulation preserves blocked work and requires each independent key to be cut", async () => {
  const view = await new FixtureCaseService().createPlan("case-1", []);
  view.steps = view.steps.filter(s => s.itemId !== "i4");
  view.items.push({ ...view.items[1]!, id: "extra" });
  const result = predict(view, "snapshot");
  const current = result.choices[0]!;
  assert.equal(outcome(current, "i4"), "remaining");
  assert.equal(outcome(current, "extra"), "remaining");
  assert.deepEqual(result.suggestedIds, ["extra", "i2"]);
  assert.equal(outcome(result.choices[3]!, "extra"), "closed");
  assert.equal(outcome(result.choices[3]!, "i2"), "closed");
  assert.equal(outcome(result.choices[3]!, "i3"), "unknown");
  assert.deepEqual(current.risks, []);
});

test("missing plan, missing snapshots and blockers cannot manufacture simulated closure", async () => {
  assert.throws(() => predict(sampleCase(), "snapshot"), { code: "INVALID_STATE" });
  const view = await new FixtureCaseService().createPlan("case-1", ["i2"]);
  view.items[1]!.capturedAt = null;
  const missing = predict(view, "snapshot");
  assert.ok(missing.choices.every(c => outcome(c, "i2") === "unknown"));
  assert.deepEqual(missing.suggestedIds, []);
  view.blockers.push("No usable reads");
  assert.ok(predict(view, "snapshot").choices.every(c => c.outcomes.every(o => o.prediction === "unknown")));
});
