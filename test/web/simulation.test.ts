import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CaseView, ReportView } from "../../src/core/api";
import type { Simulation } from "../../src/core/prediction";
import { sampleCase } from "../../src/services/fixture-service";
import { PlanReview } from "../../src/web/ui/plan-review";
import { SimulationResults } from "../../src/web/ui/simulation";

function simulation(): Simulation {
  return {
    planHash: "hash", snapshot: "snapshot", suggestedIds: ["i2"], gaps: ["Unknown collaborator access"],
    choices: [
      { name: "Current plan", risks: ["Deployment could fail"], selectedKeyIds: ["i2"],
        outcomes: [{ itemId: "i2", prediction: "closed", reason: "<script>test</script>" }] },
      { name: "Keep all keys", risks: [], selectedKeyIds: [],
        outcomes: [{ itemId: "i2", prediction: "remaining", reason: "Key still works" }] },
    ],
  };
}

function planned() {
  const view = sampleCase();
  view.plan = { id: "plan", version: 1, hash: "hash", selectedKeyIds: ["i2"], warnings: [],
    approvedAt: null, approvedBy: null, simulation: simulation() };
  return view;
}

function render(view: CaseView) {
  return renderToStaticMarkup(createElement(PlanReview, {
    actions: { view, busy: false, error: null, stale: false, run: async () => assert.fail("Unexpected write") },
  }));
}

test("review distinguishes predictions, alternatives, risks and gaps without changing the plan", () => {
  const view = planned();
  const before = structuredClone(view);
  const html = render(view);
  for (const text of ["Current plan", "Keep all keys", "Deployment could fail", "Unknown collaborator access",
    "Smallest suggested key selection", "Approve and remove access", "Comparison only", "Key still works"]) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /<script>/);
  assert.deepEqual(view, before);
});

test("a stale snapshot or mismatched plan hash replaces approval with a rebuild action", () => {
  for (const stale of [true, false]) {
    const view = planned();
    if (stale) view.plan!.stale = true;
    else view.plan!.hash = "other";
    const html = render(view);
    assert.match(html, /Simulation out of date/);
    assert.match(html, /Rebuild plan and simulation/);
    assert.doesNotMatch(html, /Approve and remove access|Compare possible outcomes/);
  }
});

test("the comparison shows divergent and missing evidence separately from the prediction", () => {
  const view = planned();
  const report: ReportView = {
    caseId: view.id, leaverName: view.leaver.name, approvedAt: null, approvedBy: null, generatedAt: view.createdAt,
    status: "complete_with_gaps", scope: "Demo", counts: { closed: 0, unknown: 1, still_open: 1 },
    items: view.items.filter(item => ["i2", "i3"].includes(item.id)),
  };
  report.items[0]!.result = { verdict: "still_open", checkedAt: view.createdAt, evidence: "Listed", reason: "present" };
  const html = renderToStaticMarkup(createElement(SimulationResults, { report, simulation: simulation() }));
  assert.match(html, /Still open \(differs from prediction\)/);
  assert.match(html, /Not simulated/);
  assert.match(html, /Unknown/);
});
