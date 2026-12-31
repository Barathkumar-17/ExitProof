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
