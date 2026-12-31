import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CaseView, Verdict } from "../../src/core/api";
import { FixtureCaseService, sampleCase } from "../../src/services/fixture-service";
import { meaning } from "../../src/web/items";
import { actionLabels } from "../../src/web/labels";
import { PlanReview } from "../../src/web/ui/plan-review";
import { advice, privacyNote } from "../../src/web/ui/report-advice";
import { ReportBody } from "../../src/web/ui/report-body";
import { blockerText, checkReasonText, reasonText } from "../../src/web/view";

const project = sampleCase().items.find((i) => i.actionId === "AS1")!;
const checked = (verdict: Verdict, reason: string) => ({ ...project, result: { verdict, reason, evidence: "", checkedAt: "2026-12-31T08:00:00.000Z" } });
async function report(verdict: Verdict, reason: string): Promise<string> {
  const base = await new FixtureCaseService().report("case-1");
  return renderToStaticMarkup(createElement(ReportBody, { report: { ...base, items: [checked(verdict, reason)] } }));
}

test("AS1 is described as one project, and the workspace only as not checked", () => {
  assert.equal(actionLabels.AS1, "Remove from the project");
  assert.match(meaning.AS1, /one Asana project/);
  assert.match(meaning.AS1, /rest of the workspace is not checked/);
  assert.match(readFileSync("src/ai/message.ts", "utf8"), /AS1: "removal from one private Asana project"/);
  const files = ["src/ai", "src/web", "src/web/ui"].flatMap((dir) => readdirSync(dir).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`));
  for (const file of files) assert.doesNotMatch(readFileSync(file, "utf8"), /workspace membership|from the workspace|into your Asana workspace/i, file);
});

test("a project that is not private says so, why it cannot be closed, and what to do", async () => {
  const html = await report("unknown", "project_not_private");
  for (const text of ["This Asana project is not private", "cannot call their access closed", "may still open it", "Make the project private in Asana"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Every item is proven closed/);
});

test("any project gap explains the privacy rule without claiming the project is open", async () => {
  const html = await report("unknown", "Cannot confirm membership in the private project.");
  assert.match(html, /Only a private project limits who can open it/);
  assert.doesNotMatch(html, /This Asana project is not private/);
  assert.match(advice(checked("unknown", "timeout")), /is private/);
  assert.match(advice(checked("still_open", "not_at_target")), /Remove this person from the project/);
});

test("a closed project and other items carry no privacy note", () => {
  assert.equal(privacyNote(checked("closed", "at_target")), null);
  for (const item of sampleCase().items) if (item.actionId !== "AS1") assert.equal(privacyNote(item), null);
});

test("a project that cannot be confirmed blocks review with the reason", () => {
  const blocker = "Discovery failed. Check asana (permission) and try discovery again.";
  assert.match(blockerText(blocker), /must be private, and the connected account must own it/);
  const view: CaseView = { ...sampleCase(), identities: [], items: [], blockers: [blocker] };
  const html = renderToStaticMarkup(createElement(PlanReview, { actions: { view, busy: false, error: null, stale: false, run: async () => {} } }));
  assert.match(html, /may still open it/);
  assert.match(reasonText("permission", "asana")!, /check that it is private/);
  assert.doesNotMatch(reasonText("permission", "github")!, /private/);
  assert.doesNotMatch(checkReasonText("project_not_private"), /_/);
});
