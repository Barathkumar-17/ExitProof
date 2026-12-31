import type { CaseView } from "./api";

export type PathNode = {
  id: string;
  kind: "person" | "account" | "membership" | "credential" | "repository" | "project" | "app" | "work";
  label: string;
};
export type PathEdge = {
  id: string; from: string; to: string; source: string; evidence: string; time: string;
  confidence: "observed" | "inferred" | "unknown";
};
export type AccessPath = { nodes: string[]; edges: string[]; survives: boolean };
export type PathReport = {
  nodes: PathNode[]; edges: PathEdge[]; paths: AccessPath[]; gaps: string[]; limited: boolean;
};

const terminal = new Set(["repository", "project", "app", "work"]);
export function tracePaths(nodes: PathNode[], edges: PathEdge[], gaps: string[] = [],
  limits = { depth: 20, paths: 2000, visits: 50000 }): PathReport {
  const missing = new Set(gaps);
  const byId = new Map<string, PathNode>();
  const byEdge = new Map<string, PathEdge>();
  const adjacent = new Map<string, PathEdge[]>();
  for (const node of nodes) {
    const old = byId.get(node.id);
    if (old && (node.kind !== old.kind || node.label !== old.label)) missing.add("Conflicting node identity. Check the source.");
    else byId.set(node.id, node);
  }
  for (const edge of edges) {
    if (!byId.has(edge.from) || !byId.has(edge.to)) {
      missing.add("An edge refers to a missing resource.");
      continue;
    }
    const prior = byEdge.get(edge.id);
    if (prior) {
      if (prior.from !== edge.from || prior.to !== edge.to) missing.add("Conflicting edge identity.");
      continue;
    }
    if (edge.confidence === "unknown") missing.add(`${edge.source} could not establish a relationship.`);
    byEdge.set(edge.id, edge);
    const list = adjacent.get(edge.from) ?? [];
    list.push(edge);
    adjacent.set(edge.from, list);
  }
  const paths: AccessPath[] = [];
  let limited = false, visits = 0;
  const walk = (node: PathNode, ids: string[], links: string[], survives: boolean) => {
    if (++visits > limits.visits || paths.length >= limits.paths || links.length > limits.depth) {
      limited = true;
      return;
    }
    if (terminal.has(node.kind)) paths.push({ nodes: ids, edges: links, survives });
    for (const edge of adjacent.get(node.id) ?? []) {
      if (visits > limits.visits || paths.length >= limits.paths) { limited = true; break; }
      if (ids.includes(edge.to)) continue;
      const next = byId.get(edge.to)!;
      walk(next, [...ids, next.id], [...links, edge.id], survives && next.kind !== "account");
    }
  };
  for (const node of byId.values()) if (node.kind === "person") walk(node, [node.id], [], true);
  if (limited) missing.add("Path enumeration reached a safety limit. Additional access is not checked.");
  return { nodes: [...byId.values()], edges: [...byEdge.values()], paths, gaps: [...missing], limited };
}

export class PathBuilder {
  private nodes = new Map<string, PathNode>();
  private edges = new Map<string, PathEdge>();
  readonly gaps = new Set<string>();
  node(kind: PathNode["kind"], key: string, label: string) {
    const id = kind + ":" + key;
    this.nodes.set(id, { id, kind, label });
    return id;
  }
  link(from: string, to: string, detail: Omit<PathEdge, "id" | "from" | "to">) {
    const id = JSON.stringify([from, to, detail.source]);
    this.edges.set(id, { id, from, to, ...detail });
  }
  report() { return tracePaths([...this.nodes.values()], [...this.edges.values()], [...this.gaps]); }
}

/** A discovery snapshot, not a statement about post-run access. Item IDs anchor planned cuts. */
export function casePaths(view: CaseView, capturedAt = view.createdAt) {
  const graph = new PathBuilder();
  const person = graph.node("person", "leaver", view.leaver.name);
  for (const message of view.blockers) graph.gaps.add(message);
  if (!view.items.length) graph.gaps.add("No discovery evidence available.");
  for (const item of view.items) {
    if (item.capturedAt === null) { graph.gaps.add("Missing snapshot for " + item.label); continue; }
    const detail = { source: item.actionId, time: item.capturedAt ?? capturedAt, evidence: item.label, confidence: "observed" as const };
    if (item.kind === "deploy_key") {
      const credential = graph.node("credential", item.id, item.label);
      const known = item.ownership !== "unknown";
      const owner = known ? person : graph.node("person", "unknown:" + item.id, "Unknown owner");
      graph.link(owner, credential, { ...detail, confidence: known ? "inferred" : "unknown",
        evidence: known ? "Leaver added this key. Possession is unverified." : "No known creator." });
      if (!known) graph.gaps.add("Unknown owner for " + item.label);
      graph.link(credential, graph.node("repository", "configured", "Configured repository"), detail);
      continue;
    }
    const account = graph.node("account", item.provider, item.provider + " account");
    graph.link(person, account, { ...detail, source: item.provider, evidence: "Matched during case discovery." });
    if (item.kind === "membership") {
      const membership = graph.node("membership", item.id, item.label);
      graph.link(account, membership, detail);
      graph.link(membership, graph.node(item.provider === "asana" ? "project" : "app", item.provider, item.label), detail);
    } else {
      graph.link(account, graph.node(item.kind === "account" ? "app" : "work", item.id, item.label), detail);
    }
  }
  graph.gaps.add("Outside collaborators, copied data and Asana task collaborators are outside the case check.");
  return graph.report();
}
