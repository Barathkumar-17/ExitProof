import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CaseView } from "../../src/core/api";
import { sampleCase, stateExamples } from "../../src/services/fixture-service";
import { caseStatusHelp, stepStateHelp } from "../../src/web/labels";
import { PlanReview } from "../../src/web/ui/plan-review";
import { RunView } from "../../src/web/ui/run-view";
import { blockerText, checkReasonText } from "../../src/web/view";

const actions = (view: CaseView) => ({ view, busy: false, error: null, stale: false, run: async () => {} });
const review = (view: CaseView) => renderToStaticMarkup(createElement(PlanReview, { actions: actions(view) }));

test("a failed look-up offers a new look-up as the main action and shows no counts", () => {
  const html = review({ ...sampleCase(), identities: [], items: [], blockers: ["Discovery failed. Check github (unavailable) and try discovery again."] });
  assert.match(html, /bg-action text-white[^>]*>Look up access again/);
  assert.match(html, /could not get a usable answer from GitHub/);
  assert.doesNotMatch(html, /Show final list|Access to remove|github \(/);
});

test("problems from the case service are written with service names", () => {
  assert.equal(blockerText("clerk: connect an administrator account."), "Clerk: connect an administrator account.");
  assert.match(blockerText("Discovery failed. Check asana (reconnect) and try discovery again."), /Asana connection needs to be reconnected/);
  assert.match(blockerText("Discovery failed. Check a service or its response and try discovery again."), /A service could not be read/);
  assert.equal(blockerText("Save all snapshots before planning."), "Save all snapshots before planning.");
});

test("no alert replaces the meaning of a list", () => {
  for (const view of stateExamples()) assert.doesNotMatch(review(view), /<[uo]l[^>]*role="alert"/);
});

test("a stopped step makes no claim about whether the change went through", () => {
  assert.doesNotMatch(stepStateHelp.failed, /not made|unchanged/);
  assert.doesNotMatch(caseStatusHelp.paused, /one step/i);
});

test("each skip button names its step", () => {
  const paused = stateExamples().find((c) => c.id === "example-paused")!;
  const html = renderToStaticMarkup(createElement(RunView, { actions: actions(paused) }));
  assert.match(html, /Skip this step<span class="sr-only">: Deploy key: old-laptop<\/span>/);
});

test("every reason a live read can give is a plain sentence", () => {
  for (const code of ["response_truncated", "pagination_limit_reached", "invalid_membership_response", "router_error", "timeout", "rate_limited", "not_found_parent_unverified"]) {
    assert.doesNotMatch(checkReasonText(code), /_|^Reason:/, code);
  }
});
