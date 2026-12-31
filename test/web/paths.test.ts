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
  for (const text of ["Graph", "Table", "Bypasses account", "Path 1 evidence", "Missing invitation list",
    "Not checked", "GitHub", "inferred", "2027-01-01T01:00:00Z", "Search paths", "aria-pressed=\"true\"",
    "Jump to evidence", "Key 42", "sample/repo", "&lt;script&gt;unsafe"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /<script>unsafe/);
});

test("search, node and dependency filters intersect without changing path numbers", () => {
  const paths = [trace, { ...trace, number: 2, survives: false }];
  assert.deepEqual(matchingPaths(paths, "  REPO ", "credential", "bypass"), [trace]);
  assert.deepEqual(matchingPaths(paths, "github", "person", "uses"), [paths[1]]);
  assert.deepEqual(matchingPaths(paths, "Avery", "project", "all"), []);
});

test("keyboard table exposes ordered steps, dependency and a named selection control", () => {
  const html = renderToStaticMarkup(createElement(PathTable, { paths: [trace], selected: trace, select: () => {} }));
  assert.match(html, /<caption/);
  assert.match(html, /scope="row"/);
  assert.match(html, /aria-pressed="true"[^>]*>Path 1/);
  assert.match(html, /Avery.*Key 42.*sample\/repo.*May remain/);
});

test("an empty or limited search never establishes closure", () => {
  const report = { ...tracePaths([], []), limited: true };
  const html = renderToStaticMarkup(createElement(PathExplorer, { report }));
  assert.match(html, /Some paths may be missing/);
  assert.match(html, /does not prove access is closed/);
});
