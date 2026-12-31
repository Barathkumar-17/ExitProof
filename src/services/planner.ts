import { createHash } from "node:crypto";
import {
  actions, providers, targetSchema, type ConnectionCheck, type DiscoveredItem,
  type IdentityMatch, type Provider, type Target,
} from "../core/contracts";

export type Matches = Partial<Record<Provider, IdentityMatch & { confirmed: boolean }>>;
export type Connections = Partial<Record<Provider, ConnectionCheck>>;
export type PlanInput = {
  caseId: string;
  version: number;
  items: (DiscoveredItem & { id: string; snapshotId: string })[];
  selectedKeyIds: string[];
  matches: Matches;
  connections: Connections;
};

export function sameAccount(provider: Provider, a: string, b: string | undefined) {
  return provider === "github" ? a.toLowerCase() === b?.toLowerCase() : a === b;
}

export function planningBlockers(matches: Matches, connections: Connections) {
  const blockers: string[] = [];
  for (const provider of providers) {
    const match = matches[provider];
    const connection = connections[provider];
    if (!match?.providerUserId || (match.confidence !== "exact" && !match.confirmed)) {
      blockers.push(`${provider}: confirm the leaver's identity.`);
    }
    if (!connection?.isAdmin || !connection.connectedUserId) {
      blockers.push(provider === "asana"
        ? "asana: connect an active project owner."
        : `${provider}: connect an administrator account.`);
    } else if (sameAccount(provider, connection.connectedUserId, match?.providerUserId)) {
      blockers.push(`${provider}: the connected account cannot be the leaver.`);
    }
  }
  return blockers;
}

export function relevantItem(item: DiscoveredItem, matches: Matches) {
  return item.kind !== "deploy_key" || item.originalOwner === null ||
    sameAccount("github", item.originalOwner, matches.github?.providerUserId);
}

type PlannedStep = { itemId: string; target: Target; dependsOn: string[]; order: number };

export function buildPlan(input: PlanInput) {
  const { caseId, version, matches, connections } = input;
  const blockers = planningBlockers(matches, connections);
  const warnings: string[] = [];
  const items = input.items.filter(item => relevantItem(item, matches)).map(item => ({
    ...item,
    ownership: item.kind === "deploy_key" && item.originalOwner === null ? "unknown" as const : item.ownership,
  })).sort((a, b) => {
    const left = actions[a.target.actionId];
    const right = actions[b.target.actionId];
    return Number(left.phase === "handover") - Number(right.phase === "handover")
      || providers.indexOf(left.provider) - providers.indexOf(right.provider)
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  const selectedKeyIds = [...new Set(input.selectedKeyIds)].sort();
  if (items.some(item => (item.kind === "deploy_key") !== (item.target.actionId === "GH3"))) {
    blockers.push("Deploy key metadata and action disagree. Discover again.");
  }
  const keys = new Set(items.filter(item => item.kind === "deploy_key").map(item => item.id));
  if (selectedKeyIds.some(id => !keys.has(id))) blockers.push("Select only discovered deploy keys.");
  if (items.some(item => !item.snapshotId)) blockers.push("Save all snapshots before planning.");
  const steps: PlannedStep[] = [];
  for (const item of items) {
    warnings.push(...item.warnings);
    if (item.blocker !== null) {
      warnings.push(item.blocker);
      continue;
    }
    if (blockers.length || (item.kind === "deploy_key" && !selectedKeyIds.includes(item.id))) continue;
    // Parsing also gives target fields a fixed order for JSON serialization.
    const target = targetSchema.parse(item.target);
    const { phase, provider } = actions[target.actionId];
    const dependsOn = phase === "access" ? [] : steps.filter(step => {
      const prior = actions[step.target.actionId];
      return prior.provider === provider && prior.phase === "access";
    }).map(step => step.itemId);
    steps.push({ itemId: item.id, target, dependsOn, order: steps.length + 1 });
  }
  const targets = steps.map(({ target, dependsOn }) => ({ target, dependsOn }));
  const hash = createHash("sha256").update(JSON.stringify({ caseId, version, selectedKeyIds, targets })).digest("hex");
  return { steps, hash, items, warnings, blockers, selectedKeyIds };
}
