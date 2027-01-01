import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type ReportView, type Verdict } from "../../src/core/api";
import { stepStates } from "../../src/core/contracts";
import { FixtureCaseService, sampleCase, stateExamples } from "../../src/services/fixture-service";
import { resultLine, stepLine } from "../../src/web/items";
import { AccessLine } from "../../src/web/ui/access-line";
import { PlanReview } from "../../src/web/ui/plan-review";
import { advice } from "../../src/web/ui/report-advice";
import { ReportBody } from "../../src/web/ui/report-body";
import { RunView } from "../../src/web/ui/run-view";

const actions = (view: ReturnType<typeof sampleCase>) => ({ view, busy: false, error: null, stale: false, run: async () => {} });
const result = (verdict: Verdict, reason = "r") => ({ verdict, reason, evidence: "e", checkedAt: "2026-12-31T08:00:00.000Z" });
const green = /(?:bg|text|border|stroke|fill)-closed/;
async function report(verdicts: (Verdict | null)[]): Promise<string> {
  const base = await new FixtureCaseService().report("case-1");
  const items = base.items.slice(0, verdicts.length).map((item, n) => ({ ...item, result: verdicts[n] ? result(verdicts[n]) : null }));
  const count = (v: Verdict) => verdicts.filter((x) => x === v).length;
  const view: ReportView = { ...base, items, counts: { closed: count("closed"), still_open: count("still_open"), unknown: count("unknown") } };
  return renderToStaticMarkup(createElement(ReportBody, { report: view }));
}

test("no step state can draw a verdict: a finished change is cut, a failed one unknown", () => {
  for (const state of stepStates) assert.ok(!["closed", "still_open"].includes(stepLine(state)), state);
  assert.equal(stepLine("done"), "cut");
  assert.equal(stepLine("failed"), "unknown");
});

test("the line follows the verifier, and missing evidence is unknown", () => {
  const item = sampleCase().items[0]!;
  assert.equal(resultLine(item), "unknown");
  assert.equal(resultLine({ ...item, result: result("still_open") }), "still_open");
  assert.equal(resultLine({ ...item, result: result("closed") }), "closed");
});

test("green appears on no review or progress screen", () => {
  for (const view of [sampleCase(), ...stateExamples()]) {
    assert.doesNotMatch(renderToStaticMarkup(createElement(PlanReview, { actions: actions(view) })), green);
    assert.doesNotMatch(renderToStaticMarkup(createElement(RunView, { actions: actions(view) })), green);
  }
  assert.match(renderToStaticMarkup(createElement(AccessLine, { state: "closed" })), green);
});

test("the report says every item is closed only when each one has a closed verdict", async () => {
  assert.match(await report(["closed", "closed"]), /Every item is proven closed/);
  for (const gap of ["still_open", "unknown", null] as const) {
    const html = await report(["closed", gap]);
    assert.doesNotMatch(html, /Every item is proven closed/);
    assert.match(html, /1 of 2 items is not proven closed/);
  }
  assert.match(await report([]), /No items were checked/);
});

test("each key offers Keep and Cut, and nothing is chosen for the admin", () => {
  const html = renderToStaticMarkup(createElement(PlanReview, { actions: actions(sampleCase()) }));
  const radios = [...html.matchAll(/<input type="radio"([^>]*)>(\w+)/g)].map((m) => [m[2], m[1]!.includes('checked=""')]);
  assert.deepEqual(radios, [["Keep", false], ["Cut", false], ["Keep", false], ["Cut", false]]);
});

test("every gap comes with something to do", () => {
  for (const item of sampleCase().items) for (const verdict of ["still_open", "unknown"] as const) for (const reason of ["reconnect", "permission", "read_error"]) {
    assert.match(advice({ ...item, result: result(verdict, reason) }), /check again/i);
  }
});
