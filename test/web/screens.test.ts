import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CaseView } from "../../src/core/api";
import { FixtureCaseService, sampleCase, stateExamples } from "../../src/services/fixture-service";
import { PlanReview } from "../../src/web/ui/plan-review";
import { ReportBody } from "../../src/web/ui/report-body";

const review = (view: CaseView) =>
  renderToStaticMarkup(createElement(PlanReview, { actions: { view, busy: false, error: null, stale: false, run: async () => {} } }));
const primaryButtons = (html: string) => html.match(/bg-action text-white/g)?.length ?? 0;

test("plan review shows matches, access, owned work, warnings and key choices", () => {
  const html = review(sampleCase());
  for (const text of ["Accounts we matched", "exact match", "GitHub organization", "Fix login", "Launch list", "Deploy key: old-laptop", "used recently", "Nobody knows who added it", "Access that will be removed", "Work that moves to Sample Successor", "Show final list", "Look up access again"]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal(primaryButtons(html), 1);
});

test("an uncertain match asks for confirmation and shows why planning is blocked", () => {
  const html = review(stateExamples().find((c) => c.id === "example-uncertain")!);
  assert.match(html, /Confirm this account/);
  assert.match(html, /role="alert"[^>]*><ul[^>]*><li>Confirm the Asana account before planning\./);
  assert.match(html, /First confirm the account that needs checking/);
  assert.equal(primaryButtons(html), 1);
});

test("a planned case offers approval of the version on screen", async () => {
  const service = new FixtureCaseService();
  await service.createPlan("case-1", ["i2"]);
  const html = review(await service.get("case-1"));
  // Approval is held down, so it is the one main action and no plain click button competes with it.
  assert.equal(html.match(/<button[^>]*class="pill hold[^"]*"[^>]*>(?:(?!<\/button>).)*Approve and remove access/g)?.length, 1);
  assert.equal(primaryButtons(html), 0);
});

test("the report shows counts, evidence, check time and scope", async () => {
  const service = new FixtureCaseService();
  const planned = await service.createPlan("case-1", ["i2"]);
  await service.approvePlan(planned.plan!.id, planned.plan!.hash, { actor: { email: "admin@example.com" } });
  for (let i = 0; i < 30; i++) await service.get("case-1");
  const html = renderToStaticMarkup(createElement(ReportBody, { report: await service.report("case-1") }));
  for (const text of ["Unknown", "Closed", "Sample evidence", "Checked ", "admin@example.com", "GitHub outside-collaborator access", "one private Asana project", "workspace membership and access as a task collaborator are not checked"]) assert.ok(html.includes(text), text);
});
