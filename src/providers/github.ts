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

const MAX_PAGES = 50;
const isoDateTime = z.iso.datetime();

const userSchema = z.object({ login: z.string().min(1) });
const membershipSchema = z.object({
  state: z.string().min(1),
  role: z.string().optional(),
  user: userSchema.optional(),
});
const addedBySchema = z.union([z.string().min(1), userSchema, z.null()]).optional();
const deployKeySchema = z.object({
  id: z.union([z.number().int(), z.string().min(1)]),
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

  async function verifyAbsent(owner: string, repoName: string, evidence: string): Promise<Observation> {
    const parentOk = await isRepoReadable(owner, repoName);
    if (!parentOk) {
      return { kind: "inconclusive", reason: "not_found_parent_unverified" };
    }
    return { kind: "at_target", evidence };
  }

  async function listAllPages<T>(
    route: "github.key.list" | "github.issue.list",
    schema: z.ZodType<T>,
    extraQuery: Record<string, string | number | boolean> = {},
  ): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await router.call({
        route,
        pathParams: { owner: org, repo },
        query: { ...extraQuery, per_page: pageSize, page },
      });
      if (res.status < 200 || res.status >= 300) {
        throw mapReadFailureToProviderError("github", res);
      }
      if (res.truncated) {
        throw new ProviderReadError("github", "unavailable");
      }
      const wrapperKey = route === "github.key.list" ? "deploy_keys" : "issues";
      const parsed = parseList(res.data, schema, wrapperKey);
      if (!parsed) {
        throw new ProviderReadError("github", "unavailable");
      }
      items.push(...parsed);
      if (parsed.length < pageSize) return items;
    }
    throw new ProviderReadError("github", "unavailable");
  }

  return {
    provider: "github",

    async checkConnection(): Promise<ConnectionCheck> {
      const meRes = await router.call({ route: "github.me" });
      if (meRes.status < 200 || meRes.status >= 300) {
        throw mapReadFailureToProviderError("github", meRes);
      }
      const me = parseUser(meRes.data);
      if (!me) throw new ProviderReadError("github", "unavailable");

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
      if (!membership) throw new ProviderReadError("github", "unavailable");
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
      if (!parsed) throw new ProviderReadError("github", "unavailable");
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

      const memberRes = await router.call({
        route: "github.member.get",
        pathParams: { org: config.org, username: input.leaverId },
      });
      if (memberRes.status >= 200 && memberRes.status < 300) {
        const parsed = parseMembership(memberRes.data);
        if (!parsed) throw new ProviderReadError("github", "unavailable");
        if (parsed.state === "active") {
          items.push({
            kind: "membership",
            externalId: `${config.org}:${input.leaverId}`,
            label: `GitHub organization (${config.org})`,
            ownership: "leaver",
            originalOwner: input.leaverId,
            lastUsedAt: null,
            warnings: [],
            blocker: null,
            target: { actionId: "GH1", params: { org: config.org, username: input.leaverId } },
          });
        }
      } else if (memberRes.status === 404) {
        const readable = await isRepoReadable(config.org, config.repo);
        if (!readable) throw mapReadFailureToProviderError("github", memberRes);
      } else {
        throw mapReadFailureToProviderError("github", memberRes);
      }

      const keys = await listAllPages("github.key.list", deployKeySchema);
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

      if (input.successorId) {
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

        const issues = await listAllPages("github.issue.list", issueSchema, {
          state: "open",
          assignee: input.leaverId,
        });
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
      }

      return items;
    },

    async observe(target: Target): Promise<Observation> {
      try {
        if (target.actionId === "GH1") {
          const res = await router.call({
            route: "github.member.get",
            pathParams: { org: target.params.org, username: target.params.username },
          });
          if (res.status === 404) {
            return verifyAbsent(target.params.org, config.repo, `Membership for ${target.params.username} is absent (404, repo readable).`);
          }
          if (res.status >= 200 && res.status < 300) {
            if (res.truncated) return { kind: "inconclusive", reason: "response_truncated" };
            const parsed = parseMembership(res.data);
            if (!parsed) return { kind: "inconclusive", reason: "invalid_membership_response" };
            return parsed.state === "active"
              ? { kind: "not_at_target", evidence: `Membership state is ${parsed.state}.` }
              : { kind: "at_target", evidence: `Membership state is ${parsed.state}.` };
          }
          return mapReadOutcome(res);
        }

        if (target.actionId === "GH3") {
          const res = await router.call({
            route: "github.key.get",
            pathParams: { owner: target.params.owner, repo: target.params.repo, key_id: target.params.keyId },
          });
          if (res.status === 404) {
            return verifyAbsent(target.params.owner, target.params.repo, `Deploy key ${target.params.keyId} is absent (404, repo readable).`);
          }
          if (res.status >= 200 && res.status < 300) {
            return { kind: "not_at_target", evidence: `Deploy key ${target.params.keyId} still exists.` };
          }
          return mapReadOutcome(res);
        }

        if (target.actionId === "GH4") {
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
      } catch {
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
