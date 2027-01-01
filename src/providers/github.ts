import { z } from "zod";
import {
  ProviderReadError,
  type ConnectionCheck,
  type DiscoveredItem,
  type DiscoveryInput,
  type IdentityMatch,
  type Observation,
  type Person,
  type ProviderAdapter,
  type Target,
  type WriteOutcome,
} from "../core/contracts";
import { mapReadFailureToProviderError, mapReadOutcome, mapWriteOutcome, type RouterClient } from "../router";

export type GitHubAdapterConfig = Readonly<{
  org: string;
  repo: string;
  pageSize?: number;
}>;

import { githubPages } from "./github-pages";

const login = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/);
const invitation = z.object({ login: login.nullable() });
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isoDateTime = z.iso.datetime();

const userSchema = z.object({ login });
const membershipSchema = z.object({
  state: z.string().min(1),
  role: z.string().optional(),
  user: userSchema.optional(),
});
const addedBySchema = z.union([z.string().min(1), userSchema, z.null()]).optional();
const deployKeySchema = z.object({
  id: z.union([z.int().positive(), z.string().regex(/^[1-9]\d*$/)]),
  title: z.string().default("Deploy key"),
  added_by: addedBySchema,
  last_used: z.string().nullable().optional(),
});
const issueSchema = z.object({
  number: z.union([z.number().int(), z.string().min(1)]),
  title: z.string().default("Untitled issue"),
  assignees: z.array(userSchema).optional(),
  assignee: userSchema.nullable().optional(),
});

function extractAddedBy(value: z.infer<typeof addedBySchema>): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  return value.login;
}

function normalizeIsoTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = isoDateTime.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function extractAssigneeLogins(issue: z.infer<typeof issueSchema>): string[] {
  const logins = new Set<string>();
  if (issue.assignee?.login) logins.add(issue.assignee.login.toLowerCase());
  for (const person of issue.assignees ?? []) {
    logins.add(person.login.toLowerCase());
  }
  return [...logins];
}

function unwrapRecord(data: unknown, wrapperKey?: string): unknown {
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const rec = data as Record<string, unknown>;
    if (wrapperKey && rec[wrapperKey] && typeof rec[wrapperKey] === "object") {
      return rec[wrapperKey];
    }
    if (rec.data && typeof rec.data === "object" && !Array.isArray(rec.data)) {
      return rec.data;
    }
  }
  return data;
}

function parseUser(data: unknown): z.infer<typeof userSchema> | null {
  const direct = userSchema.safeParse(data);
  if (direct.success) return direct.data;
  const wrapped = userSchema.safeParse(unwrapRecord(data, "user"));
  return wrapped.success ? wrapped.data : null;
}

function parseMembership(data: unknown): z.infer<typeof membershipSchema> | null {
  const direct = membershipSchema.safeParse(data);
  if (direct.success) return direct.data;
  const wrapped = membershipSchema.safeParse(unwrapRecord(data, "membership"));
  return wrapped.success ? wrapped.data : null;
}

function parseList<T>(data: unknown, schema: z.ZodType<T>, wrapperKey: string): T[] | null {
  if (Array.isArray(data)) {
    const parsed = z.array(schema).safeParse(data);
    return parsed.success ? parsed.data : null;
  }
  if (data && typeof data === "object") {
    const rec = data as Record<string, unknown>;
    const candidate = rec[wrapperKey] ?? rec.data;
    if (Array.isArray(candidate)) {
      const parsed = z.array(schema).safeParse(candidate);
      return parsed.success ? parsed.data : null;
    }
  }
  return null;
}

export function createGitHubAdapter(router: RouterClient, config: GitHubAdapterConfig): ProviderAdapter {
  const org = config.org.trim();
  const repo = config.repo.trim();
  if (!org || !repo) {
    throw new Error("GitHub adapter requires non-empty org and repo.");
  }
  const pageSize = config.pageSize ?? 100;

  async function isRepoReadable(owner: string, repoName: string): Promise<boolean> {
    try {
      const res = await router.call({ route: "github.repo.get", pathParams: { owner, repo: repoName } });
      if (res.status >= 200 && res.status < 300 && !res.truncated) return true;
      // Some routers treat GET /repos/{owner}/{repo} as a public route (404 on private repos).
      // Fall back to authenticated GET /repos/{owner}/{repo}/keys to confirm repo readability.
      if (res.status === 404) {
        const keyRes = await router.call({
          route: "github.key.list",
          pathParams: { owner, repo: repoName },
          query: { per_page: 1, page: 1 },
        });
        return (
          keyRes.status >= 200 &&
          keyRes.status < 300 &&
          !keyRes.truncated &&
          parseList(keyRes.data, deployKeySchema, "deploy_keys") !== null
        );
      }
      return false;
    } catch {
      return false;
    }
  }

  z.int().min(1).max(100).parse(pageSize);
  const keysFor = (owner: string, repo: string) =>
    githubPages(router, { route: "github.key.list", pathParams: { owner, repo } }, pageSize, deployKeySchema, k => String(k.id));

  async function membership(org: string, username: string): Promise<Observation> {
    const res = await router.call({ route: "github.member.get", pathParams: { org, username } });
    if (res.status === 404 || (res.status >= 500 && res.status < 600)) {
      const members = await githubPages(router, { route: "github.member.list", pathParams: { org } },
        pageSize, userSchema, u => u.login.toLowerCase());
      const invitations = await githubPages(router, { route: "github.invitation.list", pathParams: { org } },
        pageSize, invitation, u => u.login?.toLowerCase() ?? "");
      if (members.some(u => same(u.login, username))) return { kind: "not_at_target", evidence: "Listed organization member." };
      if (invitations.some(u => u.login && same(u.login, username))) {
        return { kind: "not_at_target", evidence: "Pending organization invitation." };
      }
      if (invitations.some(u => !u.login)) return { kind: "inconclusive", reason: "unidentified_invitation" };
      return { kind: "at_target", evidence: "Absent from complete organization member and invitation lists." };
    }
    if (res.status !== 200) return mapReadOutcome(res);
    const parsed = parseMembership(res.data);
    if (res.truncated || res.timedOut || !parsed || (parsed.user && !same(parsed.user.login, username))
      || !["active", "pending"].includes(parsed.state)) {
      return { kind: "inconclusive", reason: "invalid_membership_response" };
    }
    return { kind: "not_at_target", evidence: `Membership state is ${parsed.state}.` };
  }

  return {
    provider: "github",

    async checkConnection(): Promise<ConnectionCheck> {
      const meRes = await router.call({ route: "github.me" });
      if (meRes.status < 200 || meRes.status >= 300) {
        throw mapReadFailureToProviderError("github", meRes);
      }
      const me = parseUser(meRes.data);
      if (!me || meRes.truncated || meRes.timedOut) throw new ProviderReadError("github", "unavailable");

      const memRes = await router.call({
        route: "github.member.get",
        pathParams: { org: config.org, username: me.login },
      });
      if (memRes.status === 404) {
        const readable = await isRepoReadable(config.org, config.repo);
        if (!readable) throw mapReadFailureToProviderError("github", memRes);
        return { connectedUserId: me.login, connectedLabel: me.login, isAdmin: false };
      }
      if (memRes.status < 200 || memRes.status >= 300) {
        throw mapReadFailureToProviderError("github", memRes);
      }
      const membership = parseMembership(memRes.data);
      if (!membership || memRes.truncated || memRes.timedOut || (membership.user && !same(membership.user.login, me.login))) throw new ProviderReadError("github", "unavailable");
      return {
        connectedUserId: me.login,
        connectedLabel: me.login,
        isAdmin: membership.state === "active" && membership.role === "admin",
      };
    },

    async findPerson(person: Person): Promise<IdentityMatch[]> {
      const username = person.githubUsername?.trim();
      if (!username) return [];
      const res = await router.call({
        route: "github.member.get",
        pathParams: { org: config.org, username },
      });
      if (res.status === 404) {
        const readable = await isRepoReadable(config.org, config.repo);
        if (!readable) throw mapReadFailureToProviderError("github", res);
        return [];
      }
      if (res.status < 200 || res.status >= 300) {
        throw mapReadFailureToProviderError("github", res);
      }
      const parsed = parseMembership(res.data);
      if (!parsed || res.truncated || res.timedOut || (parsed.user && !same(parsed.user.login, username))) throw new ProviderReadError("github", "unavailable");
      const login = parsed.user?.login ?? username;
      return [{
        providerUserId: login,
        label: login,
        confidence: "exact",
        method: "username",
      }];
    },

    async discover(input: DiscoveryInput): Promise<DiscoveredItem[]> {
      const items: DiscoveredItem[] = [];

      const membershipRead = await membership(org, input.leaverId);
      if (membershipRead.kind === "not_at_target") {
        items.push({
          kind: "membership", externalId: `${org}:${input.leaverId}`, label: `GitHub organization (${org})`,
          ownership: "leaver", originalOwner: input.leaverId, lastUsedAt: null, warnings: [], blocker: null,
          target: { actionId: "GH1", params: { org, username: input.leaverId } },
        });
      } else if (membershipRead.kind !== "at_target") {
        throw new ProviderReadError("github", membershipRead.kind === "needs_person" ? membershipRead.reason : "unavailable");
      }

      const keys = await keysFor(org, repo);
      for (const key of keys) {
        const addedBy = extractAddedBy(key.added_by);
        if (addedBy && addedBy.toLowerCase() !== input.leaverId.toLowerCase()) continue;
        const keyId = String(key.id);
        const lastUsedAt = normalizeIsoTime(key.last_used);
        const warnings: string[] = [];
        if (!addedBy) warnings.push("GitHub does not say who added this key.");
        else if (lastUsedAt) warnings.push("This key was used recently. Deleting it may break a deployment.");
        items.push({
          kind: "deploy_key",
          externalId: keyId,
          label: `Deploy key: ${key.title}`,
          ownership: addedBy ? "leaver" : "unknown",
          // Use the matched leaver ID so mixed-case added_by logins match exact planner checks.
          originalOwner: addedBy ? input.leaverId : null,
          lastUsedAt,
          warnings,
          blocker: null,
          target: { actionId: "GH3", params: { owner: config.org, repo: config.repo, keyId } },
        });
      }

      if (input.successorId) try {
          let successorBlocker: string | null = null;
          const checkRes = await router.call({
            route: "github.assignee.check",
            pathParams: { owner: config.org, repo: config.repo, assignee: input.successorId },
          });
          if (checkRes.status === 404) {
            const readable = await isRepoReadable(config.org, config.repo);
            if (!readable) throw mapReadFailureToProviderError("github", checkRes);
            successorBlocker = `Successor "${input.successorId}" cannot be assigned in ${config.org}/${config.repo}.`;
          } else if (checkRes.status < 200 || checkRes.status >= 300) {
            throw mapReadFailureToProviderError("github", checkRes);
          }

          const issues = await githubPages(router, {
            route: "github.issue.list", pathParams: { owner: org, repo },
            query: { state: "open", assignee: input.leaverId },
          }, pageSize, issueSchema, i => String(i.number));
          for (const issue of issues) {
            const assignees = extractAssigneeLogins(issue);
            if (!assignees.includes(input.leaverId.toLowerCase())) continue;
            const issueNumber = String(issue.number);
            items.push({
              kind: "issue",
              externalId: issueNumber,
              label: `#${issueNumber}: ${issue.title}`,
              ownership: "leaver",
              originalOwner: input.leaverId,
              lastUsedAt: null,
              warnings: [],
              blocker: successorBlocker,
              target: {
                actionId: "GH4",
                params: {
                  owner: config.org,
                  repo: config.repo,
                  issueNumber,
                  leaver: input.leaverId,
                  successor: input.successorId,
                },
              },
            });
          }
      } catch (error) {
        if (!(error instanceof ProviderReadError)) throw error;
        // Access removal must not depend on the handover. Say it was not read, and never call it done.
        items.push({
          kind: "issue", externalId: "not-read", label: "Open issues and pull requests (not checked)",
          ownership: "unknown", originalOwner: null, lastUsedAt: null, warnings: [],
          blocker: "Open issues and pull requests could not be read. Hand them over by hand.",
          target: { actionId: "GH4", params: { owner: config.org, repo: config.repo, issueNumber: "0", leaver: input.leaverId, successor: input.successorId } },
        });
      }

      return items;
    },

    async observe(target: Target): Promise<Observation> {
      try {
        if (target.actionId === "GH1") {
          if (!login.safeParse(target.params.username).success) return { kind: "inconclusive", reason: "invalid_target" };
          return await membership(target.params.org, target.params.username);
        }
        if (target.actionId === "GH3") {
          const { owner, repo, keyId } = target.params;
          if (!/^[1-9]\d*$/.test(keyId)) return { kind: "inconclusive", reason: "invalid_target" };
          const keys = await keysFor(owner, repo);
          return keys.some(k => String(k.id) === keyId)
            ? { kind: "not_at_target", evidence: `Deploy key ${keyId} is listed.` }
            : { kind: "at_target", evidence: `Deploy key ${keyId} is absent from the complete key list.` };
        }

        if (target.actionId === "GH4") {
          if (!/^[1-9]\d*$/.test(target.params.issueNumber)) return { kind: "inconclusive", reason: "invalid_target" };
          const res = await router.call({
            route: "github.issue.get",
            pathParams: { owner: target.params.owner, repo: target.params.repo, issue_number: target.params.issueNumber },
          });
          if (res.status >= 200 && res.status < 300) {
            if (res.truncated) return { kind: "inconclusive", reason: "response_truncated" };
            const parsed = issueSchema.safeParse(res.data);
            if (!parsed.success) return { kind: "inconclusive", reason: "invalid_issue_response" };
            const assignees = extractAssigneeLogins(parsed.data);
            const hasSuccessor = assignees.includes(target.params.successor.toLowerCase());
            const hasLeaver = assignees.includes(target.params.leaver.toLowerCase());
            if (hasSuccessor && !hasLeaver) {
              return { kind: "at_target", evidence: `Issue #${target.params.issueNumber} is assigned to ${target.params.successor}.` };
            }
            return {
              kind: "not_at_target",
              evidence: `Issue #${target.params.issueNumber} assignees: ${assignees.join(", ") || "none"}.`,
            };
          }
          return mapReadOutcome(res);
        }

        return { kind: "inconclusive", reason: `unsupported_action_${target.actionId}` };
      } catch (error) {
        if (error instanceof ProviderReadError) return { kind: "inconclusive", reason: "incomplete_github_list", afterMs: error.afterMs };
        return { kind: "inconclusive", reason: "router_error" };
      }
    },

    async apply(target: Target): Promise<WriteOutcome> {
      try {
        if (target.actionId === "GH1") {
          const res = await router.call({
            route: "github.member.remove",
            pathParams: { org: target.params.org, username: target.params.username },
          });
          return mapWriteOutcome(res);
        }

        if (target.actionId === "GH3") {
          const res = await router.call({
            route: "github.key.delete",
            pathParams: { owner: target.params.owner, repo: target.params.repo, key_id: target.params.keyId },
          });
          return mapWriteOutcome(res);
        }

        if (target.actionId === "GH4") {
          if (target.params.leaver.toLowerCase() === target.params.successor.toLowerCase()) {
            return { kind: "rejected" };
          }
          const addRes = await router.call({
            route: "github.issue.assign",
            pathParams: { owner: target.params.owner, repo: target.params.repo, issue_number: target.params.issueNumber },
            body: { assignees: [target.params.successor] },
          });
          const addOutcome = mapWriteOutcome(addRes);
          if (addOutcome.kind !== "accepted") return addOutcome;

          // GitHub may ignore an invalid assignee with 201; confirm via a fresh read before removing the leaver.
          const readRes = await router.call({
            route: "github.issue.get",
            pathParams: { owner: target.params.owner, repo: target.params.repo, issue_number: target.params.issueNumber },
          });
          if (readRes.status < 200 || readRes.status >= 300 || readRes.truncated) return { kind: "uncertain" };
          const parsed = issueSchema.safeParse(readRes.data);
          if (!parsed.success) return { kind: "uncertain" };
          const assignees = extractAssigneeLogins(parsed.data);
          if (!assignees.includes(target.params.successor.toLowerCase())) {
            return { kind: "uncertain" };
          }

          const remRes = await router.call({
            route: "github.issue.unassign",
            pathParams: { owner: target.params.owner, repo: target.params.repo, issue_number: target.params.issueNumber },
            body: { assignees: [target.params.leaver] },
          });
          const remOutcome = mapWriteOutcome(remRes);
          // Successor is already added, so any unclear/failed removal must be treated as uncertain.
          if (remOutcome.kind !== "accepted") return { kind: "uncertain" };
          return { kind: "accepted" };
        }

        return { kind: "rejected" };
      } catch {
        return { kind: "uncertain" };
      }
    },
  };
}
