import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MonitorView } from "../../src/core/monitor";
import { MonitorList, Monitoring, watchWords, everyText } from "../../src/web/ui/monitoring";

const caseId = "690e5f1e-d30e-4517-a550-bd9cae2cae83";
const time = "2027-01-01T01:00:00Z";
const item = { caseId, leaver: "Sam", paused: false, minutes: 60, last: time, next: time, gaps: 0, alerts: [] };
const alert = { itemId: "790e5f1e-d30e-4517-a550-bd9cae2cae83", label: "<script>test</script>", time };

const now = Date.parse(time);
const words = (items: MonitorView["items"], enabled = true, at = now) => watchWords({ enabled, used: 0, budget: 200, items }, at).headline;

function render(items: MonitorView["items"], enabled = true) {
  return renderToStaticMarkup(createElement(MonitorList, {
    view: { enabled, used: 12, budget: 200, items }, busy: false, now, save: () => assert.fail("unexpected save"),
  }));
}

test("monitoring exposes loading, disabled and empty states", () => {
  assert.match(renderToStaticMarkup(createElement(Monitoring)), /role="status".*Loading/);
  assert.match(render([], false), /Watching is off/);
  assert.match(render([]), /Nobody to watch yet/);
});

test("the headline is never better than the saved checks", () => {
  const unknown = { ...item, alerts: [{ ...alert, status: "unknown" as const }] };
  const returned = { ...item, alerts: [{ ...alert, status: "returned" as const }] };
  assert.equal(words([item]), "All still shut");
  assert.equal(words([item, unknown, returned]), "Something came back for Sam");
  assert.equal(words([returned], false), "Something came back for Sam");
  assert.equal(words([item, unknown]), "Can’t tell for Sam");
  assert.equal(words([item, { ...item, last: null }]), "Can’t tell for Sam");
  assert.equal(words([{ ...item, paused: true }]), "Watching is paused");
  assert.equal(words([item], true, now + 3_600_000), "Checks are late");
  for (const missing of [unknown, { ...item, last: null }]) assert.doesNotMatch(render([missing]), /shut/i);
  const html = render([item, unknown, returned]);
  assert.ok(html.indexOf("Came back") < html.indexOf("Can’t tell<") && html.indexOf("Can’t tell<") < html.indexOf("Shut at the last check"));
});

test("an exit that ended with a gap is never shown as shut", () => {
  const view = { enabled: true, used: 0, budget: 200, items: [{ ...item, gaps: 1 }] };
  assert.equal(watchWords(view, now).headline, "Nothing came back");
  const html = renderToStaticMarkup(createElement(MonitorList, { view, busy: false, now, save: () => undefined }));
  assert.doesNotMatch(html, /still shut|Shut at/);
  assert.match(html, /Something else never was/);
});

test("each person has a named schedule with friendly choices, keeping the current one", () => {
  const html = render([{ ...item, minutes: 45 }]);
  assert.match(html, /Last check: .*UTC.*Next check: .*UTC/);
  assert.match(html, /Schedule for Sam/);
  assert.match(html, new RegExp(`id="case-${caseId}"`));
  assert.deepEqual([...html.matchAll(/<option value="(\d+)"/g)].map((m) => Number(m[1])), [45, 60, 360, 1440, 10080]);
  assert.match(html, /<option value="45" selected/);
  assert.deepEqual([15, 60, 360, 1440, 4320, 43200].map(everyText), ["15 minutes", "hour", "6 hours", "day", "3 days", "30 days"]);
  assert.match(html, />Pause</);
  assert.match(render([{ ...item, paused: true }]), /Next check: paused.*>Resume</);
});

test("only returned access offers a fresh exit, with no identity or approval in the link", () => {
  const unknown = render([{ ...item, alerts: [{ ...alert, status: "unknown" }] }]);
  assert.match(unknown, /couldn’t be read/);
  assert.doesNotMatch(unknown, /Came back|\/cases\/new/);
  const returned = render([{ ...item, alerts: [{ ...alert, status: "returned" }] }]);
  assert.match(returned, /is open again/);
  assert.match(returned, /&lt;script&gt;/);
  assert.ok(returned.includes(`href="/cases/new?from=${caseId}"`));
  assert.match(returned, /Nothing is cut without your approval/);
});
