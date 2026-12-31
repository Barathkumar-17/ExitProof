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

export type AsanaAdapterConfig = Readonly<{
  workspaceGid: string;
  /** Optional explicit admin user GID used only when GET /users/me is blocked by the router. */
  adminUserGid?: string;
  pageSize?: number;
}>;

const MAX_PAGES = 50;

const asanaUserSchema = z.object({
  gid: z.string().min(1),
  name: z.string().optional(),
  email: z.string().nullable().optional(),
});
const membershipSchema = z.object({
  gid: z.string().min(1).optional(),
  is_active: z.boolean().optional(),
  is_admin: z.boolean().optional(),
  user: asanaUserSchema,
});
const taskSchema = z.object({
  gid: z.string().min(1),
  name: z.string().default("Untitled task"),
  completed: z.boolean().optional(),
  assignee: asanaUserSchema.nullable().optional(),
});
const nextPageSchema = z.object({ offset: z.string().min(1) }).nullable().optional();

function pageEnvelope<T>(itemSchema: z.ZodType<T>) {
  return z.object({
    data: z.array(itemSchema),
    next_page: nextPageSchema,
  });
}

function dataEnvelope<T>(itemSchema: z.ZodType<T>) {
  return z.object({ data: itemSchema });
}

export function createAsanaAdapter(router: RouterClient, config: AsanaAdapterConfig): ProviderAdapter {
  const workspaceGid = config.workspaceGid.trim();
  if (!workspaceGid) {
    throw new Error("Asana adapter requires a non-empty workspaceGid.");
  }
  const pageSize = config.pageSize ?? 100;

  async function listAllMemberships(): Promise<Array<z.infer<typeof membershipSchema>>> {
    const out: Array<z.infer<typeof membershipSchema>> = [];
    const schema = pageEnvelope(membershipSchema);
    let offset: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await router.call({
        route: "asana.workspace.members",
        pathParams: { workspace_gid: workspaceGid },
        query: {
          limit: pageSize,
          opt_fields: "gid,is_active,is_admin,user.gid,user.name,user.email",
          ...(offset ? { offset } : {}),
        },
      });
      if (res.status < 200 || res.status >= 300) {
        throw mapReadFailureToProviderError("asana", res);
      }
      if (res.truncated) throw new ProviderReadError("asana", "unavailable");
      const parsed = schema.safeParse(res.data);
      if (!parsed.success) throw new ProviderReadError("asana", "unavailable");
      out.push(...parsed.data.data);
      offset = parsed.data.next_page?.offset;
      if (!offset) return out;
    }
    throw new ProviderReadError("asana", "unavailable");
  }

  async function listAllTasks(assigneeGid: string): Promise<Array<z.infer<typeof taskSchema>>> {
    const out: Array<z.infer<typeof taskSchema>> = [];
    const schema = pageEnvelope(taskSchema);
    let offset: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await router.call({
        route: "asana.task.list",
        query: {
          workspace: workspaceGid,
          assignee: assigneeGid,
          completed_since: "now",
          limit: pageSize,
          opt_fields: "gid,name,completed,assignee.gid",
          ...(offset ? { offset } : {}),
        },
      });
      if (res.status < 200 || res.status >= 300) {
        throw mapReadFailureToProviderError("asana", res);
      }
      if (res.truncated) throw new ProviderReadError("asana", "unavailable");
      const parsed = schema.safeParse(res.data);
      if (!parsed.success) throw new ProviderReadError("asana", "unavailable");
      out.push(...parsed.data.data);
      offset = parsed.data.next_page?.offset;
      if (!offset) return out;
    }
    throw new ProviderReadError("asana", "unavailable");
  }

  return {
    provider: "asana",

    async checkConnection(): Promise<ConnectionCheck> {
      let connectedGid = config.adminUserGid?.trim() || "";
      let connectedLabel = connectedGid;
      const meRes = await router.call({
        route: "asana.user.get",
        pathParams: { user_gid: "me" },
        query: { opt_fields: "gid,name,email" },
      });
      if (meRes.status >= 200 && meRes.status < 300 && !meRes.truncated) {
        const me = dataEnvelope(asanaUserSchema).safeParse(meRes.data);
        if (!me.success) throw new ProviderReadError("asana", "unavailable");
        connectedGid = me.data.data.gid;
        connectedLabel = me.data.data.name || me.data.data.email || me.data.data.gid;
      } else if (!connectedGid) {
        if (meRes.truncated) throw new ProviderReadError("asana", "unavailable");
        throw mapReadFailureToProviderError("asana", meRes);
      }

      const memberships = await listAllMemberships();
      const mine = memberships.find((m) => m.user.gid === connectedGid);
      const isActive = mine ? mine.is_active !== false : false;
      const isAdmin = Boolean(mine && isActive && mine.is_admin === true);

      return {
        connectedUserId: connectedGid,
        connectedLabel: mine?.user.name || mine?.user.email || connectedLabel,
        isAdmin,
      };
    },

    async findPerson(person: Person): Promise<IdentityMatch[]> {
      const targetEmail = person.email.trim().toLowerCase();
      if (!targetEmail) return [];
      const memberships = await listAllMemberships();
      const matches: IdentityMatch[] = [];
      const seen = new Set<string>();
      for (const m of memberships) {
        if (seen.has(m.user.gid)) continue;
        const email = m.user.email?.trim();
        if (email && email.toLowerCase() === targetEmail) {
          seen.add(m.user.gid);
          matches.push({
            providerUserId: m.user.gid,
            label: email,
            confidence: "exact",
            method: "email",
          });
        }
      }
      return matches;
    },

    async discover(input: DiscoveryInput): Promise<DiscoveredItem[]> {
      const items: DiscoveredItem[] = [];
      const memberships = await listAllMemberships();
      const leaverMembership = memberships.find((m) => m.user.gid === input.leaverId && m.is_active !== false);
      if (leaverMembership) {
        items.push({
          kind: "membership",
          externalId: `${config.workspaceGid}:${input.leaverId}`,
          label: `Asana workspace (${config.workspaceGid})`,
          ownership: "leaver",
          originalOwner: input.leaverId,
          lastUsedAt: null,
          warnings: [],
          blocker: null,
          target: { actionId: "AS1", params: { workspaceGid: config.workspaceGid, userGid: input.leaverId } },
        });
      }

      if (input.successorId) {
        const successorActive = memberships.some((m) => m.user.gid === input.successorId && m.is_active !== false);
        const successorBlocker = successorActive
          ? null
          : "Successor is not an active member of this Asana workspace.";
        const tasks = await listAllTasks(input.leaverId);
        for (const task of tasks) {
          if (task.completed) continue;
          if (task.assignee && task.assignee.gid !== input.leaverId) continue;
          items.push({
            kind: "task",
            externalId: task.gid,
            label: task.name,
            ownership: "leaver",
            originalOwner: input.leaverId,
            lastUsedAt: null,
            warnings: [],
            blocker: successorBlocker,
            target: { actionId: "AS2", params: { taskGid: task.gid, successorGid: input.successorId } },
          });
        }
      }

      return items;
    },

    async observe(target: Target): Promise<Observation> {
      try {
        if (target.actionId === "AS1") {
          const schema = pageEnvelope(membershipSchema);
          let offset: string | undefined;
          let complete = false;
          for (let page = 0; page < MAX_PAGES; page++) {
            const res = await router.call({
              route: "asana.workspace.members",
              pathParams: { workspace_gid: target.params.workspaceGid },
              query: {
                limit: pageSize,
                opt_fields: "gid,is_active,is_admin,user.gid",
                ...(offset ? { offset } : {}),
              },
            });
            if (res.status < 200 || res.status >= 300) {
              return mapReadOutcome(res);
            }
            if (res.truncated) return { kind: "inconclusive", reason: "response_truncated" };
            const parsed = schema.safeParse(res.data);
            if (!parsed.success) return { kind: "inconclusive", reason: "invalid_membership_response" };
            const hit = parsed.data.data.find((m) => m.user.gid === target.params.userGid);
            if (hit) {
              return hit.is_active === false
                ? { kind: "at_target", evidence: "Workspace membership is inactive." }
                : { kind: "not_at_target", evidence: "Workspace membership is still active." };
            }
            offset = parsed.data.next_page?.offset;
            if (!offset) {
              complete = true;
              break;
            }
          }
          if (!complete) {
            return { kind: "inconclusive", reason: "pagination_limit_reached" };
          }
          // Every page of the workspace membership list was read cleanly and the user was absent.
          return { kind: "at_target", evidence: "User is absent from a trusted workspace membership read." };
        }

        if (target.actionId === "AS2") {
          const res = await router.call({
            route: "asana.task.get",
            pathParams: { task_gid: target.params.taskGid },
            query: { opt_fields: "gid,assignee.gid,completed" },
          });
          if (res.status < 200 || res.status >= 300) {
            return mapReadOutcome(res);
          }
          if (res.truncated) return { kind: "inconclusive", reason: "response_truncated" };
          const parsed = dataEnvelope(taskSchema).safeParse(res.data);
          if (!parsed.success) return { kind: "inconclusive", reason: "invalid_task_response" };
          const currentAssignee = parsed.data.data.assignee?.gid ?? null;
          if (currentAssignee === target.params.successorGid) {
            return { kind: "at_target", evidence: `Task ${target.params.taskGid} is assigned to ${target.params.successorGid}.` };
          }
          return {
            kind: "not_at_target",
            evidence: `Task ${target.params.taskGid} assignee is ${currentAssignee ?? "unassigned"}.`,
          };
        }

        return { kind: "inconclusive", reason: `unsupported_action_${target.actionId}` };
      } catch {
        return { kind: "inconclusive", reason: "router_error" };
      }
    },

    async apply(target: Target): Promise<WriteOutcome> {
      try {
        if (target.actionId === "AS1") {
          const res = await router.call({
            route: "asana.workspace.remove",
            pathParams: { workspace_gid: target.params.workspaceGid },
            body: { data: { user: target.params.userGid } },
          });
          return mapWriteOutcome(res);
        }

        if (target.actionId === "AS2") {
          const res = await router.call({
            route: "asana.task.update",
            pathParams: { task_gid: target.params.taskGid },
            body: { data: { assignee: target.params.successorGid } },
          });
          const outcome = mapWriteOutcome(res);
          if (outcome.kind !== "accepted") return outcome;

          // Read back the reassigned task to confirm the new assignee persisted.
          const readRes = await router.call({
            route: "asana.task.get",
            pathParams: { task_gid: target.params.taskGid },
            query: { opt_fields: "gid,assignee.gid" },
          });
          if (readRes.status < 200 || readRes.status >= 300 || readRes.truncated) return { kind: "uncertain" };
          const parsed = dataEnvelope(taskSchema).safeParse(readRes.data);
          if (!parsed.success) return { kind: "uncertain" };
          if (parsed.data.data.assignee?.gid !== target.params.successorGid) {
            return { kind: "uncertain" };
          }
          return { kind: "accepted" };
        }

        return { kind: "rejected" };
      } catch {
        return { kind: "uncertain" };
      }
    },
  };
}
