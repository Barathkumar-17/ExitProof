import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Finding, Scan } from "../../src/core/scan";
import { ScanResults } from "../../src/web/ui/scan-results";
import { RosterTable } from "../../src/web/ui/scan-screen";

const ghost: Finding = {
  status: "ghost", provider: "github", kind: "member", change: "new", accountId: "leaver-gh",
  resource: "demo", externalId: "leaver-gh", score: 50, lastUsedAt: null, write: null,
  evidence: "<script>untrusted</script>", reason: "Not on roster",
};
const scan: Scan = {
  id: "690e5f1e-d30e-4517-a550-bd9cae2cae83", previousId: null, mode: "simulated",
  createdAt: "2027-01-01T01:00:00Z", count: 3, gaps: 1, resolved: [],
  findings: [{ ...ghost, status: "not_checked", change: "unconfirmed" }, ghost, { ...ghost, status: "active" }],
};

test("scan evidence describes gaps and only links the current ghost to an explicit offboarding form", () => {
  const html = renderToStaticMarkup(createElement(ScanResults, { scan, historical: false }));
  assert.match(html, /1 place not checked/);
  assert.match(html, /can’t say whether access ended/);
  assert.match(html, /1 on your team/);
  assert.match(html, /&lt;script&gt;untrusted/);
  assert.doesNotMatch(html, /<script>untrusted/);
  assert.equal(html.match(/\/cases\/new\?scan=/g)?.length, 1);
  assert.match(html, /finding=1/);
  assert.match(html, /aria-label="Start an exit for leaver-gh"/);
  const historical = renderToStaticMarkup(createElement(ScanResults, { scan, historical: true }));
  assert.match(historical, /This scan is out of date/);
  assert.doesNotMatch(historical, /\/cases\/new/);
});

test("resolved rows retain previous evidence and never create a case link", () => {
  const html = renderToStaticMarkup(createElement(ScanResults, {
    scan: { ...scan, previousId: scan.id, findings: [], gaps: 0, count: 0, resolved: [ghost] }, historical: false,
  }));
  assert.match(html, /1 no longer listed since the last scan/);
  assert.match(html, /&lt;script&gt;untrusted/);
  assert.doesNotMatch(html, /\/cases\/new/);
});

test("roster preview uses labelled columns and pages after 20 people", () => {
  const people = Array.from({ length: 21 }, (_, i) => ({ name: "Person " + i, github: "gh" + i, clerk: "", asana: "" }));
  const html = renderToStaticMarkup(createElement(RosterTable, { people, caption: "Preview" }));
  assert.match(html, /Preview \(21\)/);
  assert.equal(html.match(/scope="col"/g)?.length, 4);
  assert.match(html, /Person 19/);
  assert.doesNotMatch(html, /Person 20/);
  assert.match(html, /Next/);
});
