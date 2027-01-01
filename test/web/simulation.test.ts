import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CaseView, ReportView } from "../../src/core/api";
import type { Simulation } from "../../src/core/prediction";
import { sampleCase } from "../../src/services/fixture-service";
import { PlanReview } from "../../src/web/ui/plan-review";
import { ReviewDecision } from "../../src/web/ui/review-decision";
import { ReportBody } from "../../src/web/ui/report-body";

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
  for (const text of ["Your plan", "Keep every key", "Deployment could fail", "Unknown collaborator access",
    "The fewest keys to cut", "Approve and remove access", "Only to compare", "Key still works"]) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /<script\b/i);
  assert.deepEqual(view, before);
});

test("a stale snapshot or mismatched plan hash replaces approval with a rebuild action", () => {
  for (const stale of [true, false]) {
    const view = planned();
    if (stale) view.plan!.stale = true;
    else view.plan!.hash = "other";
    const html = render(view);
    assert.match(html, /Prediction out of date/);
    assert.match(html, /Make the plan again/);
    assert.doesNotMatch(html, /Approve and remove access|What could break/);
  }
});

test("the detail sheet cannot approve the previous plan while new key choices are unsaved", () => {
  const noWrite = () => assert.fail("Interaction expected");
  const html = renderToStaticMarkup(createElement(ReviewDecision, {
    view: planned(), selected: [], choicesSaved: false, busy: false, blockedBy: null,
    lookAgainFirst: false, readAgain: noWrite, showList: noWrite, approve: noWrite,
  }));
  assert.match(html, /Make the plan again/);
  assert.doesNotMatch(html, /Approve and remove access/);
});

test("the report shows divergent and missing evidence separately from the prediction", () => {
  const view = planned();
  const report: ReportView = {
    caseId: view.id, leaverName: view.leaver.name, approvedAt: null, approvedBy: null, generatedAt: view.createdAt,
    status: "complete_with_gaps", scope: "Demo", counts: { closed: 0, unknown: 1, still_open: 1 },
    items: view.items.filter(item => ["i2", "i3"].includes(item.id)),
  };
  report.items[0]!.result = { verdict: "still_open", checkedAt: view.createdAt, evidence: "Listed", reason: "present" };
  const predictions = new Map(simulation().choices[0]!.outcomes.map(o => [o.itemId, o.prediction]));
  const html = renderToStaticMarkup(createElement(ReportBody, { report, predictions }));
  assert.match(html, /Differs from the prediction/);
  assert.match(html, /Not predicted/);
  assert.match(html, /Unknown/);
});
