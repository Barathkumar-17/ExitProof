import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { sampleCase, stateExamples } from "../../src/services/fixture-service";
import { progressOf, rowsFor } from "../../src/web/scene";
import { CaseScreen } from "../../src/web/ui/case-screen";
import { HoldButton } from "../../src/web/ui/hold-button";
import { Phases, Stage, type StageProps } from "../../src/web/ui/scene/stage";
import { StatePage } from "../../src/web/ui/scene/state-page";

/** Removes tags until none are left, so nothing tag-like survives. */
function plain(html: string): string {
  const next = html.replace(/<[^>]*>/g, "");
  return next === html ? next : plain(next);
}
const text = (html: string) => plain(html).trim();
/** What every picture must keep: one title, hidden drawings and a name on each control. */
function accessible(html: string) {
  assert.equal(html.match(/<h1/g)?.length, 1, "one h1");
  for (const [tag] of html.matchAll(/<(?:svg|canvas)[^>]*>/g)) assert.match(tag, /aria-hidden="true"/);
  for (const [, attributes, inner] of html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)) assert.ok(/aria-label="[^"]+"/.test(attributes!) || text(inner!), "unnamed button");
  for (const [, inner] of html.matchAll(/<a [^>]*>(.*?)<\/a>/g)) assert.ok(text(inner!), "unnamed link");
  assert.doesNotMatch(html, /tabindex="[1-9]/);
}
const view = sampleCase();
const stage = (props: Partial<StageProps> = {}) => renderToStaticMarkup(createElement(Stage, {
  headline: "5 ways in", rows: rowsFor(view, progressOf(view), {}, null), label: "What Sample Leaver can reach", leaver: "Sample Leaver", successor: "Sample Successor", door: 0, onChoose: () => {}, ...props,
}));

test("the picture is a named list in words, with colour and drawings as extras", () => {
  const html = stage();
  accessible(html);
  assert.match(html, /<ul class="rows" aria-label="What Sample Leaver can reach">/);
  assert.equal(html.match(/<li/g)?.length, view.items.length);
  for (const row of rowsFor(view, progressOf(view), {}, null)) assert.ok(html.includes(row.name) && html.includes(row.note), row.name);
});

test("each key has its own named choice, and neither side is pressed yet", () => {
  const html = stage();
  for (const name of ["old-laptop key", "legacy-server key"]) assert.ok(html.includes(`role="group" aria-label="${name}"`), name);
  assert.equal(html.match(/aria-pressed="false"/g)?.length, 4);
  assert.doesNotMatch(html, /aria-pressed="true"/);
  const cut = stage({ rows: rowsFor(view, progressOf(view), { i2: true }, null) });
  assert.match(cut, /aria-pressed="true">Cut</);
  assert.equal(cut.match(/aria-pressed="true"/g)?.length, 1);
  assert.doesNotMatch(stage({ onChoose: undefined }), /aria-pressed/, "nothing to press when choosing is closed");
});

test("a row action says which row it is for", () => {
  const [row] = rowsFor(view, progressOf(view), {}, null);
  assert.match(stage({ rows: [{ ...row!, action: { label: "Skip", run: () => {} } }] }), /<button[^>]*aria-label="Skip: GitHub organization"/);
});

test("the steps say where the case is, and an empty doorway still has a title", () => {
  const html = stage({ rows: [], leaver: null, successor: null, top: createElement(Phases, { at: 1 }) });
  accessible(html);
  assert.match(html, /aria-current="step">Cut</);
  assert.equal(html.match(/aria-current/g)?.length, 1);
});

test("state pages have one title, and only a busy one is a status", () => {
  const page = renderToStaticMarkup(createElement(StatePage, { headline: "Not found", text: "Check the link.", children: createElement("a", { href: "/" }, "All exits") }));
  accessible(page);
  assert.doesNotMatch(page, /role="status"/);
  const busy = renderToStaticMarkup(createElement(StatePage, { headline: "Opening", busy: true }));
  accessible(busy);
  assert.match(busy, /role="status"/);
});

test("the hold button is a real button with its label as the name", () => {
  const html = renderToStaticMarkup(createElement(HoldButton, { label: "Hold to cut Sam off", onDone: () => assert.fail("nothing was pressed") }));
  assert.match(html, /^<button type="button"/);
  assert.equal(text(html), "Hold to cut Sam off");
  assert.match(html, /class="fill" aria-hidden="true"/);
  assert.doesNotMatch(html, /disabled/);
  assert.match(renderToStaticMarkup(createElement(HoldButton, { label: "Hold", disabled: true, onDone: () => {} })), /<button[^>]* disabled=""/);
});

test("the whole case screen keeps one title and named controls in every state", () => {
  const base = sampleCase();
  const done = { ...stateExamples()[0]!, status: "complete_with_gaps" as const };
  for (const initial of [{ ...base, status: "draft" as const, items: [] }, { ...base, status: "discovering" as const }, base, { ...base, items: [] }, { ...base, blockers: ["Look again."] }, ...stateExamples(), done]) {
    accessible(renderToStaticMarkup(createElement(CaseScreen, { initial, exportMode: "fixture" })));
  }
});
