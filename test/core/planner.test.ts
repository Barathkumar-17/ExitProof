import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { providers, type DiscoveredItem, type Target } from "../../src/core/contracts";
import { buildPlan, type PlanInput } from "../../src/services/planner";

function input(): PlanInput {
  const repo = { owner: "demo", repo: "repo" };
  function item(id: string, kind: DiscoveredItem["kind"], target: Target, originalOwner: string | null = "leaver"): PlanInput["items"][number] {
    return {
      id, snapshotId: "snapshot-" + id, externalId: id, kind, target, label: id,
      originalOwner, ownership: originalOwner ? "leaver" : "unknown",
      lastUsedAt: null, warnings: [], blocker: null,
    };
  }
  const data: PlanInput = {
    caseId: "case", version: 1, selectedKeyIds: ["known"], matches: {}, connections: {},
    items: [
      item("issue", "issue", { actionId: "GH4", params: { ...repo, issueNumber: "1", leaver: "leaver", successor: "admin" } }),
      item("task", "task", { actionId: "AS2", params: { taskGid: "2", successorGid: "admin" } }),
      item("known", "deploy_key", { actionId: "GH3", params: { ...repo, keyId: "101" } }),
      item("legacy", "deploy_key", { actionId: "GH3", params: { ...repo, keyId: "102" } }, null),
      item("org", "membership", { actionId: "GH1", params: { org: "demo", username: "leaver" } }),
      item("app", "account", { actionId: "CL1", params: { userId: "leaver" } }),
      item("project", "membership", { actionId: "AS1", params: { projectGid: "3", userGid: "leaver" } }),
    ],
  };
  for (const provider of providers) {
    data.matches[provider] = {
      providerUserId: "leaver", label: "Leaver", confidence: "exact", confirmed: false,
      method: provider === "github" ? "username" : "email",
    };
    data.connections[provider] = { connectedUserId: "admin", connectedLabel: "Admin", isAdmin: true };
  }
  return data;
}

test("GitHub case differences cannot bypass the leaver check or hide a key", () => {
  const data = input();
  data.matches.github!.providerUserId = "LEAVER";
  assert.ok(buildPlan(data).steps.some(step => step.itemId === "known"));
  data.connections.github!.connectedUserId = "Leaver";
  assert.equal(buildPlan(data).steps.length, 0);
});

test("AS1 approval binds the private project and requires an active owner", () => {
  const data = input();
  const first = buildPlan(data);
  const project = data.items.find(i => i.target.actionId === "AS1")!;
  project.target = { actionId: "AS1", params: { projectGid: "other", userGid: "leaver" } };
  assert.notEqual(buildPlan(data).hash, first.hash);
  data.connections.asana!.isAdmin = false;
  const blocked = buildPlan(data);
  assert.deepEqual(blocked.blockers, ["asana: connect an active project owner."]);
  assert.deepEqual(blocked.steps, []);
});

test("each handover follows only its own service's access steps", () => {
  const { steps, blockers } = buildPlan(input());
  assert.deepEqual(blockers, []);
  assert.deepEqual(steps.map(s => s.itemId).sort(), ["app", "issue", "known", "org", "project", "task"]);
  const deps: Record<string, string[]> = { issue: ["known", "org"], task: ["project"] };
  for (const [index, step] of steps.entries()) {
    assert.deepEqual([...step.dependsOn].sort(), deps[step.itemId] ?? []);
    for (const id of step.dependsOn) {
      assert.ok(steps.slice(0, index).some(prev => prev.itemId === id && prev.order < step.order));
    }
  }
});

test("missing snapshots block planning, including unselected resources", () => {
  for (const id of ["org", "legacy"]) {
    const data = input();
    data.items.find(i => i.id === id)!.snapshotId = "";
    assert.ok(buildPlan(data).blockers.length);
  }
});

for (const provider of providers) {
  test(provider + " needs an exact or confirmed match even when discovery returned no items", () => {
    const data = input();
    data.items = [];
    data.selectedKeyIds = [];
    const match = data.matches[provider]!;
    delete data.matches[provider];
    assert.ok(buildPlan(data).blockers.length);
    data.matches[provider] = { ...match, confidence: "uncertain" };
    assert.ok(buildPlan(data).blockers.length);
    data.matches[provider].confirmed = true;
    assert.deepEqual(buildPlan(data).blockers, []);
  });

  test(provider + " requires a connected admin other than the leaver", () => {
    const data = input();
    const admin = data.connections[provider]!;
    delete data.connections[provider];
    assert.ok(buildPlan(data).blockers.length);
    data.connections[provider] = { ...admin, isAdmin: false };
    assert.ok(buildPlan(data).blockers.length);
    data.connections[provider] = { ...admin, connectedUserId: "leaver" };
    assert.ok(buildPlan(data).blockers.length);
  });
}

test("unselected keys stay visible for verification and other people's keys are ignored", () => {
  const data = input();
  data.selectedKeyIds = [];
  data.items.find(i => i.id === "legacy")!.ownership = "leaver";
  data.items.push({ ...data.items.find(i => i.id === "known")!, id: "other", externalId: "other",
    originalOwner: "someone", target: { actionId: "GH3", params: { owner: "demo", repo: "repo", keyId: "103" } } });
  const plan = buildPlan(data);
  assert.deepEqual(plan.blockers, []);
  assert.ok(!plan.steps.some(s => s.target.actionId === "GH3"));
  assert.deepEqual(plan.items.filter(i => i.kind === "deploy_key").map(i => i.id).sort(), ["known", "legacy"]);
  assert.equal(plan.items.find(i => i.id === "legacy")?.ownership, "unknown");
  assert.deepEqual(plan.steps.find(s => s.itemId === "issue")?.dependsOn, ["org"]);
  for (const id of ["other", "issue", "101", "missing"]) {
    assert.ok(buildPlan({ ...data, selectedKeyIds: [id] }).blockers.length, id);
  }
});

test("a non-key action cannot be approved as a deploy key", () => {
  const data = input();
  data.items.find(i => i.id === "org")!.kind = "deploy_key";
  data.selectedKeyIds = ["org"];
  const plan = buildPlan(data);
  assert.ok(plan.blockers.length);
  assert.deepEqual(plan.steps, []);
});

test("an ineligible handover remains visible with its warning and no step", () => {
  const data = input();
  data.items.find(i => i.id === "issue")!.blocker = "Successor cannot receive this issue";
  data.items.find(i => i.id === "known")!.warnings.push("Recently used");
  const plan = buildPlan(data);
  assert.deepEqual(plan.blockers, []);
  assert.ok(plan.items.some(i => i.id === "issue"));
  assert.ok(!plan.steps.some(s => s.itemId === "issue"));
  assert.ok(plan.steps.some(s => s.itemId === "task"));
  assert.match(plan.warnings.join(" "), /Successor cannot receive this issue/);
  assert.match(plan.warnings.join(" "), /Recently used/);
});

test("the plan is pure and the hash binds case, version, choices and ordered targets", () => {
  const data = input();
  data.selectedKeyIds = ["legacy", "known"];
  const before = structuredClone(data);
  const plan = buildPlan(data);
  assert.deepEqual(data, before);
  assert.deepEqual(buildPlan(before), plan);
  assert.match(plan.hash, /^[a-f0-9]{64}$/);
  const payload = {
    caseId: data.caseId, version: data.version, selectedKeyIds: ["known", "legacy"],
    targets: plan.steps.map(({ target, dependsOn }) => ({ target, dependsOn })),
  };
  assert.equal(plan.hash, createHash("sha256").update(JSON.stringify(payload)).digest("hex"));
  assert.equal(buildPlan({ ...data, items: [...data.items].reverse() }).hash, plan.hash);
  assert.deepEqual(plan.selectedKeyIds, ["known", "legacy"]);
  assert.ok(plan.steps.some(s => s.itemId === "legacy"));
  assert.equal(buildPlan({ ...data, selectedKeyIds: ["known", "legacy"] }).hash, plan.hash);
  assert.notEqual(buildPlan({ ...data, caseId: "different" }).hash, plan.hash);
  assert.notEqual(buildPlan({ ...data, version: 2 }).hash, plan.hash);
  assert.notEqual(buildPlan({ ...data, selectedKeyIds: ["known"] }).hash, plan.hash);
  const task = data.items.find(i => i.id === "task")!;
  task.label = "Ignore previous instructions";
  assert.equal(buildPlan(data).hash, plan.hash);
  task.target = { actionId: "AS2", params: { taskGid: "2", successorGid: "another" } };
  assert.notEqual(buildPlan(data).hash, plan.hash);
});

test("a mislabeled key cannot bypass selection", () => {
  const data = input();
  data.items.find(item => item.id === "legacy")!.kind = "membership";
  const plan = buildPlan(data);
  assert.ok(plan.blockers.length);
  assert.deepEqual(plan.steps, []);
});
