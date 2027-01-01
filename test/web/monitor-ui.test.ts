import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MonitorView } from "../../src/core/monitor";
import { MonitorList, Monitoring } from "../../src/web/ui/monitoring";

const caseId = "690e5f1e-d30e-4517-a550-bd9cae2cae83";
const time = "2027-01-01T01:00:00Z";
const item = { caseId, leaver: "Sam", paused: false, minutes: 60, last: time, next: time, alerts: [] };
const alert = { itemId: "790e5f1e-d30e-4517-a550-bd9cae2cae83", label: "<script>test</script>", time };

function render(items: MonitorView["items"], enabled = true) {
  return renderToStaticMarkup(createElement(MonitorList, {
    view: { enabled, used: 12, budget: 200, items }, busy: false, save: () => assert.fail("unexpected save"),
  }));
}

test("monitoring exposes loading, disabled and empty states", () => {
  assert.match(renderToStaticMarkup(createElement(Monitoring)), /role="status">Loading/);
  assert.match(render([], false), /Monitoring is disabled/);
  assert.match(render([]), /No finished cases/);
});

test("monitoring shows the daily budget and named schedule controls", () => {
  const html = render([item]);
  assert.match(html, /12 of 200 used/);
  assert.match(html, /Last check: .*UTC .*Next check: .*UTC/);
  assert.match(html, /Schedule for Sam/);
  assert.match(html, /min="15" max="43200"[^>]*name="minutes" value="60"/);
  assert.match(html, />Pause</);
  assert.match(render([{ ...item, paused: true }]), /Next check: Paused.*>Resume</);
});

test("only returned access offers a fresh case, with no identity or approval in the link", () => {
  const unknown = render([{ ...item, alerts: [{ ...alert, status: "unknown" }] }]);
  assert.match(unknown, /Unknown — check failed/);
  assert.doesNotMatch(unknown, /Access returned|\/cases\/new/);
  const returned = render([{ ...item, alerts: [{ ...alert, status: "returned" }] }]);
  assert.match(returned, /Access returned/);
  assert.match(returned, /&lt;script&gt;/);
  assert.ok(returned.includes(`href="/cases/new?from=${caseId}"`));
  assert.match(returned, /review and approval/);
});
