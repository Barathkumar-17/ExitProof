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
  projectGid: string;
  /** Optional explicit connected user GID used only when GET /users/me is blocked by the router. */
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
const projectSchema = z.object({
  gid: z.string().min(1),
  name: z.string().optional(),
  privacy_setting: z.string().min(1),
  owner: z.object({ gid: z.string().min(1) }).nullable().optional(),
  members: z.array(z.object({ gid: z.string().min(1) })),
});
const taskSchema = z.object({
  gid: z.string().min(1),
  name: z.string().default("Untitled task"),
  completed: z.boolean().optional(),
  assignee: asanaUserSchema.nullable().optional(),
});
/** A listed task must say which projects hold it, or the list cannot be limited to the configured one. */
const listedTaskSchema = taskSchema.extend({ projects: z.array(z.object({ gid: z.string().min(1) })) });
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
  const projectGid = config.projectGid.trim();
  if (!workspaceGid) {
    throw new Error("Asana adapter requires a non-empty workspaceGid.");
  }
  if (!projectGid) {
    throw new Error("Asana adapter requires a non-empty projectGid.");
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

  async function readProject(targetProjectGid: string): Promise<z.infer<typeof projectSchema>> {
    // Omit opt_fields: Produck/Composio returns 502 composio_tool_failed when opt_fields is passed on GET /projects/{project_gid}.
    const res = await router.call({
      route: "asana.project.get",
      pathParams: { project_gid: targetProjectGid },
    });
    if (res.status < 200 || res.status >= 300) {
      throw mapReadFailureToProviderError("asana", res);
    }
    if (res.truncated) throw new ProviderReadError("asana", "unavailable");
    const parsed = dataEnvelope(projectSchema).safeParse(res.data);
    if (!parsed.success || parsed.data.data.gid !== targetProjectGid) {
      throw new ProviderReadError("asana", "unavailable");
    }
    return parsed.data.data;
  }

  async function listAllTasks(assigneeGid: string): Promise<Array<z.infer<typeof listedTaskSchema>>> {
    const out: Array<z.infer<typeof listedTaskSchema>> = [];
    const schema = pageEnvelope(listedTaskSchema);
    let offset: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await router.call({
        route: "asana.task.list",
        query: {
          workspace: workspaceGid,
          assignee: assigneeGid,
          completed_since: "now",
          limit: pageSize,
          opt_fields: "name,completed,assignee,projects",
          ...(offset ? { offset } : {}),
        },
      });
      if (res.status < 200 || res.status >= 300) {
        throw mapReadFailureToProviderError("asana", res);
      }
      if (res.truncated) throw new ProviderReadError("asana", "unavailable");
      // Produck/Composio wraps Asana task lists as { data: { data: [...], next_page }, next_page }.
      const rawBody = res.data && typeof res.data === "object" && "data" in res.data
        ? (res.data as { data: unknown }).data
        : null;
      const candidate =
        rawBody && typeof rawBody === "object" && !Array.isArray(rawBody) && "data" in rawBody
          ? rawBody
          : res.data;
      const parsed = schema.safeParse(candidate);
      if (!parsed.success) throw new ProviderReadError("asana", "unavailable");
      out.push(...parsed.data.data);
      // The next page may be named inside the wrapper, outside it, or both. Two different ones prove nothing.
      const outside = z.object({ next_page: nextPageSchema }).safeParse(res.data);
      if (!outside.success) throw new ProviderReadError("asana", "unavailable");
      const offsets = new Set([parsed.data.next_page?.offset, outside.data.next_page?.offset].filter((o) => o !== undefined));
      if (offsets.size > 1) throw new ProviderReadError("asana", "unavailable");
      offset = [...offsets][0];
      if (!offset) return out;
    }
    throw new ProviderReadError("asana", "unavailable");
  }

  async function askWhoAmI(): Promise<{ gid: string; label: string }> {
    const res = await router.call({ route: "asana.user.get", pathParams: { user_gid: "me" }, query: { opt_fields: "gid,name,email" } });
    if (res.status < 200 || res.status >= 300) throw mapReadFailureToProviderError("asana", res);
    if (res.truncated) throw new ProviderReadError("asana", "unavailable");
    const me = dataEnvelope(asanaUserSchema).safeParse(res.data);
    if (!me.success) throw new ProviderReadError("asana", "unavailable");
    return { gid: me.data.data.gid, label: me.data.data.name || me.data.data.email || me.data.data.gid };
  }

  /** The service's own answer wins. The configured ID stands in only when that read is blocked. */
  async function connectedAccount(): Promise<{ gid: string; label: string }> {
    const configured = config.adminUserGid?.trim();
    try {
      return await askWhoAmI();
    } catch (error) {
      if (!configured) throw error;
      return { gid: configured, label: configured };
    }
  }

  return {
    provider: "asana",

    async checkConnection(): Promise<ConnectionCheck> {
      const me = await connectedAccount();
      const connectedGid = me.gid;
      const connectedLabel = me.label;

      const memberships = await listAllMemberships();
      const mine = memberships.find((m) => m.user.gid === connectedGid);
      const isActive = mine ? mine.is_active !== false : false;
      const project = await readProject(projectGid);
      // Per docs/CONTRACTS.md, AS1 requires an active connected user who owns the configured project.
      const isOwner = project.owner?.gid === connectedGid;

      return {
        connectedUserId: connectedGid,
        connectedLabel: mine?.user.name || mine?.user.email || connectedLabel,
        isAdmin: isActive && isOwner,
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
      const project = await readProject(projectGid);
      const isLeaverMember = project.members.some((m) => m.gid === input.leaverId);
      if (isLeaverMember) {
        const privacyBlocker =
          project.privacy_setting === "private"
            ? null
            : `Asana project "${project.name || project.gid}" must be private before removing access (current: ${project.privacy_setting}).`;
        items.push({
          kind: "membership",
          externalId: `${project.gid}:${input.leaverId}`,
          label: `Asana project (${project.name || project.gid})`,
          ownership: "leaver",
          originalOwner: input.leaverId,
          lastUsedAt: null,
          warnings: [],
          blocker: privacyBlocker,
          target: { actionId: "AS1", params: { projectGid: project.gid, userGid: input.leaverId } },
        });
      }

      if (input.successorId) {
        const successorActive = memberships.some((m) => m.user.gid === input.successorId && m.is_active !== false);
        const successorBlocker = successorActive
          ? null
          : "Successor is not an active member of this Asana workspace.";
        const tasks = await listAllTasks(input.leaverId);
        for (const task of tasks) {
          if (task.completed || !task.projects.some((p) => p.gid === project.gid)) continue;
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
          const res = await router.call({
            route: "asana.project.get",
            pathParams: { project_gid: target.params.projectGid },
          });
          if (res.status < 200 || res.status >= 300) {
            // Project 404 is never trusted as removed.
            return mapReadOutcome(res);
          }
          if (res.truncated) return { kind: "inconclusive", reason: "response_truncated" };
          const parsed = dataEnvelope(projectSchema).safeParse(res.data);
          if (!parsed.success) return { kind: "inconclusive", reason: "invalid_project_response" };
          const project = parsed.data.data;
          if (project.gid !== target.params.projectGid) {
            return { kind: "inconclusive", reason: "project_id_mismatch" };
          }
          if (project.privacy_setting !== "private") {
            return { kind: "inconclusive", reason: "project_not_private" };
          }
          const stillMember = project.members.some((m) => m.gid === target.params.userGid);
          return stillMember
            ? { kind: "not_at_target", evidence: `User is still a member of private project ${project.gid}.` }
            : { kind: "at_target", evidence: `User is absent from private project ${project.gid} members.` };
        }

        if (target.actionId === "AS2") {
          // Omit opt_fields: Produck/Composio strips dotted assignee.gid on GET /tasks/{task_gid}.
          const res = await router.call({
            route: "asana.task.get",
            pathParams: { task_gid: target.params.taskGid },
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
          // Confirmed from live Asana OpenAPI schema in Produck: data.members is a comma-separated string.
          const res = await router.call({
            route: "asana.project.remove",
            pathParams: { project_gid: target.params.projectGid },
            body: { data: { members: target.params.userGid } },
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

          // Read back the reassigned task (without opt_fields, which Produck/Composio strips).
          const readRes = await router.call({
            route: "asana.task.get",
            pathParams: { task_gid: target.params.taskGid },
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
