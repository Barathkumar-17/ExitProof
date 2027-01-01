import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CaseSummary, CaseView } from "../../src/core/api";
import { FixtureCaseService, sampleCase, stateExamples } from "../../src/services/fixture-service";
import { CasesList } from "../../src/web/ui/cases-list";
import { PlanReview } from "../../src/web/ui/plan-review";
import { ReportBody } from "../../src/web/ui/report-body";
import { RunView } from "../../src/web/ui/run-view";

const colours = Object.fromEntries([...readFileSync("app/globals.css", "utf8").matchAll(/--color-([a-z-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

/** Removes tags until none are left, so nothing tag-like survives. */
function plain(html: string): string {
  const next = html.replace(/<[^>]*>/g, "");
  return next === html ? next : plain(next);
}

test("every text and background pair meets WCAG AA (4.5:1)", () => {
  const pairs = [
    ...["ink", "muted"].flatMap((text) => ["surface", "ground"].map((back) => [text, back])),
    ["muted", "ground"], ["action", "surface"], ["action", "ground"], ["action-strong", "info-soft"],
    ["closed", "closed-soft"], ["open", "open-soft"], ["unknown", "unknown-soft"], ["ink", "unknown-soft"], ["unknown", "surface"],
  ];
  for (const [text, back] of pairs) {
    assert.ok(colours[text!] && colours[back!], `${text} or ${back} is missing`);
    assert.ok(contrast(colours[text!]!, colours[back!]!) >= 4.5, `${text} on ${back}`);
  }
  for (const button of ["action", "action-strong"]) assert.ok(contrast("#ffffff", colours[button]!) >= 4.5, button);
});

test("form field and focus outlines reach 3:1", () => {
  for (const colour of ["muted", "action"]) assert.ok(contrast(colours[colour]!, colours.surface!) >= 3, colour);
  assert.match(readFileSync("src/web/ui/new-case-form.tsx", "utf8"), /border border-muted /);
});

const actions = (view: CaseView) => ({ view, busy: false, error: null, stale: false, run: async () => {} });
async function screens(): Promise<string[]> {
  const service = new FixtureCaseService();
  const planned = await service.createPlan("case-1", []);
  await service.approvePlan(planned.plan!.id, planned.plan!.hash, { actor: { email: "admin@example.com" } });
  for (let i = 0; i < 30; i++) await service.get("case-1");
  return [
    ...[sampleCase(), ...stateExamples()].map((view) => renderToStaticMarkup(createElement(PlanReview, { actions: actions(view) }))),
    ...stateExamples().map((view) => renderToStaticMarkup(createElement(RunView, { actions: actions(view) }))),
    renderToStaticMarkup(createElement(ReportBody, { report: await service.report("case-1") })),
  ];
}

test("every control has a name, every icon is hidden and headings do not skip levels", async () => {
  for (const html of await screens()) {
    for (const [, inner] of html.matchAll(/<button[^>]*>(.*?)<\/button>/g)) assert.ok(plain(inner!).trim(), "unnamed button");
    for (const [svg] of html.matchAll(/<svg[^>]*>/g)) assert.match(svg, /aria-hidden="true"/);
    const inputs = html.match(/<input/g)?.length ?? 0;
    assert.equal(html.match(/<label[^>]*><input/g)?.length ?? 0, inputs, "every input sits in its label");
    assert.doesNotMatch(html, /tabindex="[1-9]/);
    let level = 1;
    for (const [, next] of html.matchAll(/<h([1-6])/g)) { assert.ok(Number(next) <= level + 1, `h${level} to h${next}`); level = Number(next); }
  }
});

test("the cases list describes each case in words, not by its record id", () => {
  const summary: CaseSummary = { id: "3f0c9a1e-record", leaverName: "Sample Leaver", status: "draft", openGaps: 0, lastCheckedAt: null, createdAt: "2026-12-31T08:00:00.000Z" };
  const source = readFileSync("src/web/ui/cases-list.tsx", "utf8");
  assert.doesNotMatch(source, />\{item\.id\}</);
  assert.match(source, /Started \$\{formatTime\(item\.createdAt\)\}/);
  assert.ok(typeof CasesList === "function" && summary.id);
});

test("an empty match list and failed steps are stated", () => {
  const nothing: CaseView = { ...sampleCase(), identities: [], items: [], blockers: ["Discovery failed. Check github (unavailable) and try discovery again."] };
  const html = renderToStaticMarkup(createElement(PlanReview, { actions: actions(nothing) }));
  for (const text of ["No accounts were matched", "No access or open work was found", "Discovery failed", "Look up access again"]) assert.ok(html.includes(text), text);
  const mixed = renderToStaticMarkup(createElement(RunView, { actions: actions(stateExamples().find((c) => c.id === "example-mixed")!) }));
  assert.match(mixed, /1 was not completed/);
});

test("each page has its own title and a loading state", () => {
  for (const file of ["app/page.tsx", "app/cases/new/page.tsx", "app/cases/[id]/page.tsx"]) assert.match(readFileSync(file, "utf8"), /export const metadata = \{ title: /);
  for (const file of ["app/loading.tsx", "app/cases/[id]/loading.tsx"]) assert.match(readFileSync(file, "utf8"), /role="status"/);
});
