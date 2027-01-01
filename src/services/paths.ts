import { PathBuilder } from "../core/paths";
import type { PersonRow, Scan } from "../core/scan";
export { casePaths } from "../core/paths";
import { scanService } from "./scans";

const idFor = (provider: string, id: string) => provider + ":" + (provider === "github" ? id.toLowerCase() : id);

export function inventoryPaths(scan: Scan, roster: PersonRow[]) {
  const graph = new PathBuilder();
  const people = new Map<string, string>();
  for (const [i, person] of roster.entries()) {
    for (const p of ["github", "asana", "clerk"] as const) {
      if (person[p]) people.set(idFor(p, person[p]), graph.node("person", String(i), person.name));
    }
  }
  for (const item of scan.findings) {
    const { provider, kind, resource, externalId, accountId, evidence } = item;
    if (item.status === "not_checked" || kind === "gap") {
      graph.gaps.add(`${provider} / ${resource}: ${evidence}`);
      continue;
    }
    const key = JSON.stringify([provider, kind, resource, externalId]);
    const accountKey = accountId ? idFor(provider, accountId) : key;
    const matched = people.get(accountKey);
    const person = matched ?? graph.node("person", accountKey, accountId ?? "Unknown owner");
    const detail = { source: provider + " " + kind, time: scan.createdAt, evidence, confidence: "observed" as const };
    if (!accountId) graph.gaps.add(`Owner not checked for ${resource} / ${externalId}.`);
    if (kind === "key") {
      const credential = graph.node("credential", key, "Deploy key " + externalId);
      graph.link(person, credential, { ...detail, confidence: accountId ? "inferred" : "unknown",
        evidence: "Creator attribution does not prove possession. " + evidence });
      graph.link(credential, graph.node("repository", resource, resource), detail);
      continue;
    }
    const account = graph.node("account", accountKey, provider + " / " + (accountId ?? "Unknown"));
    graph.link(person, account, { source: matched ? "Roster" : "Provider ID", time: scan.createdAt,
      evidence: matched ? "ID on the saved roster." : "No current person matched this ID.",
      confidence: matched ? "observed" : accountId ? "inferred" : "unknown" });
    const target = graph.node(kind === "project" ? "project" : "app", idFor(provider, resource), provider + " / " + resource);
    if (kind === "account") {
      graph.link(account, target, { ...detail, confidence: "inferred" });
      graph.gaps.add("Clerk account inventory does not establish active sessions.");
    } else {
      const relation = graph.node("membership", key, kind + " / " + resource);
      graph.link(account, relation, detail);
      graph.link(relation, target, { ...detail, confidence: kind === "invitation" ? "inferred" : "observed" });
    }
  }
  graph.gaps.add("Organization membership does not establish individual repository rights. Work assignments are checked during case discovery.");
  return graph.report();
}

export async function scanPaths(id: string) {
  const service = scanService();
  return inventoryPaths(await service.get(id), await service.snapshotRoster(id));
}
