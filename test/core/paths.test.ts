import assert from "node:assert/strict";
import { test } from "node:test";
import { tracePaths, type PathNode, type PathEdge } from "../../src/core/paths";
import { inventoryPaths, casePaths } from "../../src/services/paths";
import { sampleCase } from "../../src/services/fixture-service";
import { Scans } from "../../src/services/scans";
import { inventory } from "../../src/providers/inventory";

const node = (kind: PathNode["kind"]): PathNode => ({ kind, id: kind, label: kind });
const edge = (from: string, to: string): PathEdge => ({
  id: from + to, from, to, source: "test", evidence: "read", time: "2027-01-01T00:00:00Z", confidence: "observed",
});

test("all simple paths survive cycles, deduplicate repeated edges and expose graph limits", () => {
  const nodes = [node("person"), node("account"), node("credential"), node("repository")];
  const edges = [edge("person", "account"), edge("person", "account"), edge("account", "person"),
    edge("account", "repository"), edge("person", "credential"), edge("credential", "repository")];
  const report = tracePaths(nodes, edges);
  assert.deepEqual(report.paths.map(p => p.survives), [false, true]);
  assert.equal(report.limited, false);
  assert.equal(tracePaths(nodes, edges, [], { depth: 1, paths: 100, visits: 200 }).limited, true);
  assert.equal(tracePaths(nodes, edges, [], { depth: 3, paths: 1, visits: 200 }).paths.length, 1);
  assert.ok(tracePaths(nodes, [edge("person","missing")]).gaps.length);
});

test("case paths distinguish independent credentials, ownership gaps and assigned work", () => {
  const view = sampleCase();
  const report = casePaths(view);
  assert.equal(report.paths.length, view.items.length);
  assert.equal(report.paths.filter(p => p.survives).length, 2);
  assert.equal(report.nodes.filter(n => n.kind === "work").length, 2);
  assert.ok(report.gaps.some(g => g.includes("legacy-server")));
  assert.ok(report.edges.every(e => e.source && e.evidence && e.time && e.confidence));
});

test("historical paths use the roster captured at scan time even after replacement", async () => {
  const service = new Scans(null, "simulated", inventory);
  const scan = await service.run();
  const csv = "name,github,clerk,asana\nChanged,successor-gh,,";
  await service.replace(csv, (await service.preview(csv)).digest);
  const report = inventoryPaths(scan, await service.snapshotRoster(scan.id));
  assert.ok(report.nodes.some(n => n.label === "Sample Successor"));
  assert.ok(!report.nodes.some(n => n.label === "Changed"));
  assert.ok(report.paths.some(p => p.survives));
});
