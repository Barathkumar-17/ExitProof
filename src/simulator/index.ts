// Fake services with real contract behaviour. No network calls.
import { ProviderReadError } from "../core/contracts";
import type { AdapterRegistry, DiscoveredItem, Observation, Provider, ProviderAdapter, Target, WriteOutcome } from "../core/contracts";

export type World = {
  member: boolean; banned: boolean; project: { gid: string; private: boolean; ownerGid: string; connectedActive: boolean; members: string[] };
  keys: Record<string, { title: string; addedBy: string | null; lastUsedAt: string | null }>;
  issues: Record<string, { title: string; assignee: string }>;
  tasks: Record<string, { title: string; assignee: string }>;
  writes: string[];
};
export const createWorld = (): World => ({
  member: true, banned: false,
  project: { gid: "900", private: true, ownerGid: "as-successor", connectedActive: true, members: ["as-leaver", "as-successor"] },
  keys: {
    "101": { title: "old-laptop", addedBy: "leaver-gh", lastUsedAt: "2026-12-30T09:00:00.000Z" },
    "102": { title: "legacy-server", addedBy: null, lastUsedAt: null },
    "103": { title: "ci", addedBy: "successor-gh", lastUsedAt: null },
  },
  issues: { "1": { title: "Fix login", assignee: "leaver-gh" }, "2": { title: "Update docs", assignee: "leaver-gh" } },
  tasks: { "501": { title: "Launch list", assignee: "as-leaver" }, "502": { title: "Vendor call", assignee: "as-leaver" } },
  writes: [],
});

function reached(w: World, t: Target): boolean {
  switch (t.actionId) {
    case "GH1": return !w.member;
    case "GH3": return !(t.params.keyId in w.keys);
    case "GH4": return w.issues[t.params.issueNumber]?.assignee === t.params.successor;
    case "CL1": return w.banned;
    case "AS1": return w.project.private && !w.project.members.includes(t.params.userGid);
    case "AS2": return w.tasks[t.params.taskGid]?.assignee === t.params.successorGid;
  }
}
function change(w: World, t: Target): void {
  w.writes.push(t.actionId);
  switch (t.actionId) {
    case "GH1": w.member = false; break;
    case "GH3": delete w.keys[t.params.keyId]; break;
    case "GH4": { const issue = w.issues[t.params.issueNumber]; if (issue) issue.assignee = t.params.successor; break; }
    case "CL1": w.banned = true; break;
    case "AS1": w.project.members = w.project.members.filter(id => id !== t.params.userGid); break;
    case "AS2": { const task = w.tasks[t.params.taskGid]; if (task) task.assignee = t.params.successorGid; break; }
  }
}

/**
 * `save` runs after every write, before the outcome is returned. The worker loads
 * a case's world, passes it here and saves it, so changes survive a restart.
 */
export function createSimulatedAdapters(world: World = createWorld(), save: (world: World) => Promise<void> = async () => {}): AdapterRegistry {
  const base = (over: Pick<DiscoveredItem, "kind" | "externalId" | "label" | "target"> & Partial<DiscoveredItem>): DiscoveredItem =>
    ({ ownership: "leaver", originalOwner: null, lastUsedAt: null, warnings: [], blocker: null, ...over });
  const discover: Record<Provider, ProviderAdapter["discover"]> = {
    github: async ({ leaverId, successorId }) => {
      const repo = { owner: "demo-org", repo: "demo-repo" };
      const items: DiscoveredItem[] = [];
      if (world.member) items.push(base({ kind: "membership", externalId: `demo-org:${leaverId}`, label: "GitHub organization", target: { actionId: "GH1", params: { org: "demo-org", username: leaverId } } }));
      for (const [keyId, key] of Object.entries(world.keys)) {
        if (key.addedBy !== null && key.addedBy !== leaverId) continue;
        items.push(base({ kind: "deploy_key", externalId: keyId, label: `Deploy key: ${key.title}`, originalOwner: key.addedBy,
          ownership: key.addedBy === null ? "unknown" : "leaver", lastUsedAt: key.lastUsedAt,
          warnings: key.addedBy === null ? ["GitHub does not say who added this key."] : key.lastUsedAt ? ["This key was used recently. Deleting it may break a deployment."] : [],
          target: { actionId: "GH3", params: { ...repo, keyId } } }));
      }
      if (successorId) for (const [issueNumber, issue] of Object.entries(world.issues))
        if (issue.assignee === leaverId) items.push(base({ kind: "issue", externalId: issueNumber, label: issue.title, originalOwner: leaverId, target: { actionId: "GH4", params: { ...repo, issueNumber, leaver: leaverId, successor: successorId } } }));
      return items;
    },
    clerk: async ({ leaverId }) => [base({ kind: "account", externalId: leaverId, label: "Internal app account", target: { actionId: "CL1", params: { userId: leaverId } } })],
    asana: async ({ leaverId, successorId }) => {
      const items: DiscoveredItem[] = [];
      const { project } = world;
      if (!project.private) throw new ProviderReadError("asana", "permission");
      if (project.members.includes(leaverId)) items.push(base({
        kind: "membership", externalId: `${project.gid}:${leaverId}`, label: "Private Asana project",
        originalOwner: leaverId, target: { actionId: "AS1", params: { projectGid: project.gid, userGid: leaverId } },
      }));
      if (successorId) for (const [taskGid, task] of Object.entries(world.tasks))
        if (task.assignee === leaverId) items.push(base({ kind: "task", externalId: taskGid, label: task.title, originalOwner: leaverId, target: { actionId: "AS2", params: { taskGid, successorGid: successorId } } }));
      return items;
    },
  };
  const ids: Record<Provider, [string, string]> = {
    github: ["leaver-gh", "successor-gh"], clerk: ["user-leaver", "user-successor"], asana: ["as-leaver", "as-successor"],
  };
  const activeOwner = () => world.project.connectedActive && world.project.ownerGid === ids.asana[1];
  const matchesProject = (target: Extract<Target, { actionId: "AS1" }>) =>
    target.params.projectGid === world.project.gid && target.params.userGid === ids.asana[0];
  const make = (provider: Provider): ProviderAdapter => ({
    provider,
    checkConnection: async () => ({ connectedUserId: ids[provider][1], connectedLabel: provider === "asana" ? "Test successor" : "Test admin", isAdmin: provider !== "asana" || activeOwner() }),
    findPerson: async (person) => {
      const [leaver, successor] = ids[provider];
      const providerUserId = person.email === "leaver@example.com" ? leaver : person.email === "successor@example.com" ? successor : null;
      return providerUserId ? [{ providerUserId, label: person.email, confidence: "exact", method: provider === "github" ? "username" : "email" }] : [];
    },
    discover: discover[provider],
    observe: async (target): Promise<Observation> => {
      if (target.actionId === "AS1" && (!matchesProject(target) || !world.project.private)) {
        return { kind: "inconclusive", reason: "Cannot confirm membership in the private project." };
      }
      return reached(world, target)
        ? { kind: "at_target", evidence: "Simulator shows the target state." }
        : { kind: "not_at_target", evidence: "Simulator shows the original state." };
    },
    apply: async (target): Promise<WriteOutcome> => {
      if (target.actionId === "AS1" && (!matchesProject(target) || !world.project.private || !activeOwner())) {
        return { kind: "needs_person", reason: "permission" };
      }
      change(world, target);
      await save(world);
      return { kind: "accepted" };
    },
  });
  return { github: make("github"), clerk: make("clerk"), asana: make("asana") };
}
