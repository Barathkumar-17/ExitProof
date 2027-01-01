import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { tracePaths, type PathNode } from "../../src/core/paths";
import { matchingPaths, PathExplorer, PathTable } from "../../src/web/ui/path-explorer";

const nodes: PathNode[] = [
  { id: "1", label: "Avery", kind: "person" },
  { id: "2", label: "Key 42", kind: "credential" },
  { id: "3", label: "sample/repo", kind: "repository" },
];
const detail = { source: "GitHub", evidence: "<script>unsafe</script>", time: "2027-01-01T01:00:00Z", confidence: "inferred" as const };
const edges = [{ id: "a", from: "1", to: "2", ...detail }, { id: "b", from: "2", to: "3", ...detail }];
const trace = { nodes, edges, number: 1, survives: true };

test("path explorer highlights the selected path and escapes provider evidence", () => {
  const report = tracePaths(nodes, edges, ["Missing invitation list"]);
  const html = renderToStaticMarkup(createElement(PathExplorer, { report }));
  for (const text of ["Strings", "Table", "1 way survives deleting the account", "Path 1 evidence", "Missing invitation list",
    "Not checked", "GitHub", "Likely, not proven", "2027-01-01T01:00:00Z", "aria-expanded=\"true\"",
    "Key 42", "sample/repo", "&lt;script&gt;unsafe"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /<script>unsafe/);
});

test("surviving paths come first and gaps are never dropped", () => {
  const account: PathNode = { id: "4", label: "github account", kind: "account" }, app: PathNode = { id: "5", label: "App", kind: "app" };
  const report = tracePaths([...nodes, account, app], [{ id: "c", from: "1", to: "4", ...detail }, { id: "d", from: "4", to: "5", ...detail }, ...edges], ["GH3 could not establish a relationship.", "Brand new gap"]);
  const html = renderToStaticMarkup(createElement(PathExplorer, { report }));
  assert.ok(html.indexOf("Key 42") < html.indexOf("GitHub account"));
  assert.match(html, /GitHub doesn’t show who holds at least one of these/);
  assert.match(html, /Brand new gap/);
  assert.doesNotMatch(html, /GH3/);
});

test("search, node and dependency filters intersect without changing path numbers", () => {
  const paths = [trace, { ...trace, number: 2, survives: false }];
  assert.deepEqual(matchingPaths(paths, "  REPO ", "credential", "bypass"), [trace]);
  assert.deepEqual(matchingPaths(paths, "github", "person", "uses"), [paths[1]]);
  assert.deepEqual(matchingPaths(paths, "Avery", "project", "all"), []);
});

test("keyboard table exposes ordered steps, dependency and a named selection control", () => {
  const html = renderToStaticMarkup(createElement(PathTable, { paths: [trace], selected: trace.number, select: () => {} }));
  assert.match(html, /<caption/);
  assert.match(html, /scope="row"/);
  assert.match(html, /aria-expanded="true"[^>]*>Path 1/);
  assert.match(html, /Avery.*Key 42.*sample\/repo.*May stay open/);
});

test("an empty or limited search never establishes closure", () => {
  const report = { ...tracePaths([], []), limited: true };
  const html = renderToStaticMarkup(createElement(PathExplorer, { report }));
  assert.match(html, /Some paths may be missing/);
  assert.match(html, /does not prove access is closed/);
});
