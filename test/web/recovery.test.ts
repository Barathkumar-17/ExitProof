import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { caseStatuses, type CaseView, type ReportView, verdicts } from "../../src/core/api";
import { stepStates } from "../../src/core/contracts";
import { FixtureCaseService, stateExamples } from "../../src/services/fixture-service";
import { caseStatusHelp, stepStateHelp, verdictStyles } from "../../src/web/labels";
import { checkReasonText, pausedProviders, reasonText, sortByVerdict, waitText } from "../../src/web/view";
import { ReportBody } from "../../src/web/ui/report-body";
import { RunView } from "../../src/web/ui/run-view";

const example = (id: string) => stateExamples().find((c) => c.id === id)!;
const run = (view: CaseView) => renderToStaticMarkup(createElement(RunView, { actions: { view, busy: false, error: null, stale: false, run: async () => {} } }));

test("every status explains itself", () => {
  for (const status of caseStatuses) assert.ok(caseStatusHelp[status]);
  for (const state of stepStates) assert.ok(stepStateHelp[state]);
  for (const verdict of verdicts) assert.ok(verdictStyles[verdict].label);
});

test("open and unknown rows come before closed ones, keeping their order", () => {
  const result = (verdict: "closed" | "still_open" | "unknown") => ({ verdict, reason: "r", evidence: "e", checkedAt: "2026-12-31T08:00:00.000Z" });
  const base = example("example-paused").items[0]!;
  const items = [
    { ...base, id: "a", result: result("closed") }, { ...base, id: "b", result: result("unknown") },
    { ...base, id: "c", result: result("still_open") }, { ...base, id: "d", result: null },
    { ...base, id: "e", result: result("still_open") },
  ];
  assert.deepEqual(sortByVerdict(items).map((i) => i.id), ["c", "e", "b", "d", "a"]);
});

test("the report renders gaps first with evidence and check time visible", async () => {
  const service = new FixtureCaseService();
  const planned = await service.createPlan("case-1", []);
  await service.approvePlan(planned.plan!.id, planned.plan!.hash, { actor: { email: "admin@example.com" } });
  for (let i = 0; i < 30; i++) await service.get("case-1");
  const report: ReportView = await service.report("case-1");
  const html = renderToStaticMarkup(createElement(ReportBody, { report }));
  assert.ok(html.indexOf("legacy-server") < html.indexOf("Fix login"), "unknown before closed");
  assert.match(html, /not proven closed/);
  assert.doesNotMatch(html, /<details/);
});

test("pause reasons and waits are written in plain words", () => {
  for (const reason of ["reconnect", "permission", "conflict", "cannot_verify", "retry_limit", "rejected", "read_error", "skipped"]) {
    assert.doesNotMatch(reasonText(reason, "github")!, /_/);
  }
  assert.match(reasonText("reconnect", "asana")!, /Asana/);
  assert.equal(reasonText(null, "github"), null);
  const now = Date.parse("2026-12-31T08:04:30.000Z");
  assert.equal(waitText("2026-12-31T08:05:00.000Z", now), "Tries again in 30 seconds, at 08:05:00 UTC.");
  assert.equal(waitText("2026-12-31T08:00:00.000Z", now), "Next try is due now.");
  assert.equal(waitText("2026-12-31T08:05:00.000Z", null), "Tries again at 08:05:00 UTC.");
});

test("a paused case shows why, offers Resume for the service and Skip for the step", () => {
  const view = example("example-paused");
  assert.deepEqual(pausedProviders(view), ["github"]);
  const html = run(view);
  for (const text of ["Continue with GitHub", "Skip this step", "needs to be reconnected", "2 attempts"]) assert.ok(html.includes(text), text);
  assert.equal(html.match(/bg-action text-white/g)?.length, 1);
});

test("a mixed run shows waits, checks and failures, with nothing to resume or skip", () => {
  const html = run(example("example-mixed"));
  for (const text of ["Waiting to retry", "Tries again", "Checking result", "Not completed", "retry limit"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Continue with |Skip this step/);
});

test("the verifier's reason codes are shown as sentences", () => {
  for (const code of ["at_target", "not_at_target", "unknown_owner", "reconnect", "permission", "read_error", "unavailable", "missing_evidence", "invalid_target", "rate_limit"]) {
    assert.doesNotMatch(checkReasonText(code), /_/);
    assert.notEqual(checkReasonText(code), code);
  }
  assert.equal(checkReasonText("Fresh read confirms closure."), "Fresh read confirms closure.");
});
