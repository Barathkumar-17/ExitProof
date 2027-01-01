import { AppError, type CaseView } from "./api";
import { casePaths, tracePaths, type PathReport } from "./paths";
import type { Simulation } from "./prediction";

type Item = CaseView["items"][number];
type Choice = Simulation["choices"][number];
type Outcome = Choice["outcomes"][number];

// Each access item has exactly one independent cut in the discovery graph.
// Cutting a membership cannot remove a credential or transfer an assignment.
function anchor(item: Item) {
  switch (item.kind) {
    case "account": return "app:" + item.id;
    case "membership": return "membership:" + item.id;
    case "deploy_key": return "credential:" + item.id;
    default: return "work:" + item.id;
  }
}

function project(graph: PathReport, items: Item[], applied: Set<string>) {
  const cuts = new Set<string>();
  const transfers = new Set<string>();
  for (const item of items) {
    if (!applied.has(item.id)) continue;
    if (item.kind === "issue" || item.kind === "task") transfers.add(anchor(item));
    else cuts.add(anchor(item));
  }
  const nodes = graph.nodes.filter(node => !cuts.has(node.id));
  const edges = graph.edges.filter(edge => !cuts.has(edge.from) && !cuts.has(edge.to))
    .map(edge => transfers.has(edge.to) ? { ...edge, from: "person:successor" } : edge);
  if (transfers.size) nodes.push({ id: "person:successor", kind: "person", label: "Successor" });
  const after = tracePaths(nodes, edges);
  const remaining = new Set<string>();
  const transferred = new Set<string>();
  for (const path of after.paths) {
    const reached = path.nodes[0] === "person:successor" ? transferred : remaining;
    for (const id of path.nodes) reached.add(id);
  }
  return { remaining, transferred, limited: after.limited };
}

/** A counterfactual on saved graph data only. Nothing here reads or writes a provider. */
export function predict(view: CaseView, snapshot: string): Simulation {
  if (!view.plan) throw new AppError("INVALID_STATE", "Create a plan before simulating.");
  const graph = casePaths(view);
  const reachable = new Set(graph.paths.flatMap(path => path.nodes));
  const gaps = new Set(graph.gaps);
  const keys = view.items.filter(item => item.kind === "deploy_key");
  // Every known key bypasses its owner's account and has its own removable
  // edge. Omitting any one leaves that path. Other access steps are mandatory.
  const suggestedIds = keys.filter(k => k.ownership === "leaver" && reachable.has(anchor(k))).map(k => k.id).sort();
  const steps = new Map(view.steps.map(step => [step.itemId, step.actionId]));
  function choice(name: string, selectedKeyIds: string[], current = false): Choice {
    const selected = new Set(selectedKeyIds);
    const applied = new Set<string>();
    const risks: string[] = [];
    for (const item of view.items) {
      const planned = steps.get(item.id) === item.actionId;
      if (item.kind === "deploy_key") {
        if (!selected.has(item.id) || (current && !planned)) continue;
        if (item.lastUsedAt) {
          const age = Date.parse(item.capturedAt ?? view.createdAt) - Date.parse(item.lastUsedAt);
          const recent = age >= 0 && age <= 30 * 86400000;
          risks.push(`${item.label} was used${recent ? " recently" : ""} (${item.lastUsedAt}). Removing it could break a deployment.`);
        } else if (item.ownership === "unknown") {
          risks.push(`${item.label} has no known owner. Check what relies on it before deletion.`);
        }
      } else if (!planned) continue;
      applied.add(item.id);
    }
    const after = project(graph, view.items, applied);
    const outcomes = view.items.map((item): Outcome => {
      const itemId = item.id;
      const id = anchor(item);
      if (!reachable.has(id) || graph.limited || after.limited || view.blockers.length) {
        gaps.add(`Insufficient discovery evidence for ${item.label}.`);
        return { itemId, prediction: "unknown", reason: "Incomplete discovery or path coverage." };
      }
      if (after.remaining.has(id)) {
        if (item.ownership === "unknown") {
          return { itemId, prediction: "unknown", reason: "Kept key with an unidentified creator." };
        }
        const reason = item.kind === "deploy_key" ? "The key can still work independently of the account."
          : id.startsWith("work:") ? "No transfer step. The existing assignment remains." : "No step cuts this path.";
        return { itemId, prediction: "remaining", reason };
      }
      if (after.transferred.has(id)) return { itemId, prediction: "transferred", reason: "Assignment moves to the successor." };
      if (!applied.has(itemId)) return { itemId, prediction: "unknown", reason: "No matching planned action." };
      return { itemId, prediction: "closed", reason: "The planned removal would cut this path. A fresh read must verify it." };
    });
    return { name, selectedKeyIds: [...selectedKeyIds], outcomes, risks };
  }
  const choices = [
    choice("Current plan", view.plan.selectedKeyIds, true),
    choice("Keep all keys", []),
    choice("Delete all keys", keys.map(key => key.id).sort()),
    choice("Minimum for known paths", suggestedIds),
  ];
  return { planHash: view.plan.hash, snapshot, choices, suggestedIds, gaps: [...gaps] };
}
