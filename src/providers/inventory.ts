import { z } from "zod";
import type { InventoryRow } from "../core/scan";
import {
  createProduckMcpTransport, createRouterClient, getAllowedRoute,
  type RouterClient, type RouterRequest, type RouterResponse,
} from "../router";
import { createWorld } from "../simulator";
import { githubPages } from "./github-pages";
import { validateProduckMcpUrl } from "./index";

type Scope = { org?: string; projectGid?: string };
const accountId = z.string().regex(/^[\w-]{1,128}$/);
const login = z.object({ login: accountId });
const repo = z.object({ name: z.string().regex(/^[\w.-]{1,100}$/).refine(s => s !== "." && s !== "..") });
const numericId = z.union([z.int().positive(), z.string().regex(/^[1-9]\d*$/)]).transform(String);
const invitation = z.object({ id: numericId, login: accountId.nullable() });
const key = z.object({
  id: numericId, read_only: z.boolean().optional(),
  added_by: z.union([accountId, login]).nullish(),
  last_used: z.iso.datetime({ offset: true }).nullish(),
});
const user = z.object({ id: accountId, banned: z.boolean() });
const complete = z.object({
  body_truncated: z.literal(false).optional(), truncated: z.literal(false).optional(),
  incomplete_results: z.literal(false).optional(), error: z.null().optional(),
});
const project = complete.extend({
  gid: accountId, privacy_setting: z.literal("private"), members: z.array(z.object({ gid: accountId })),
});

function readOnly(router: RouterClient): RouterClient {
  return {
    async call<T>(request: RouterRequest) {
      const spec = getAllowedRoute(request.route);
      if (spec?.method !== "GET" || spec.write || request.body !== undefined) throw new Error("Read-only scan");
      return router.call<T>(request);
    },
  };
}

function body(response: RouterResponse): unknown {
  if (response.status !== 200 || response.timedOut || response.truncated) throw new Error("Incomplete read");
  return response.data;
}

async function clerkUsers(router: RouterClient, limit: number) {
  const users = new Map<string, z.infer<typeof user>>();
  const page = complete.extend({
    data: z.array(user), total_count: z.int().nonnegative().optional(), has_more: z.boolean().optional(),
  });
  let total: number | undefined;
  for (let i = 0; i < 50; i++) {
    const res = await router.call({ route: "clerk.user.list", query: { limit, offset: users.size, order_by: "+created_at" } });
    const raw = body(res);
    const parsed = page.parse(Array.isArray(raw) ? { data: raw } : raw);
    if (parsed.total_count !== undefined) {
      if (total !== undefined && total !== parsed.total_count) throw new Error("Count changed");
      total = parsed.total_count;
    }
    for (const item of parsed.data) {
      if (users.has(item.id)) throw new Error("Repeated user");
      users.set(item.id, item);
    }
    const next = Object.entries(res.headers ?? {}).some(([k, v]) => k.toLowerCase() === "link" && /rel="?next/i.test(v ?? ""));
    if (parsed.data.length > limit || (total !== undefined && users.size > total)) throw new Error("Count mismatch");
    if (parsed.data.length < limit && !parsed.has_more && !next && (total === undefined || users.size === total)) {
      return Array.from(users.values());
    }
    if (!parsed.data.length) throw new Error("Incomplete page");
  }
  throw new Error("Page limit reached");
}

/** Complete a source before publishing its rows. Failures remain scoped to that source. */
export async function readInventory(client: RouterClient, scope: Scope, pageSize = 100, checked?: Set<string>): Promise<InventoryRow[]> {
  z.int().min(1).max(100).parse(pageSize);
  const router = readOnly(client);
  const rows: InventoryRow[] = [];
  const org = scope.org?.trim() || "";
  const projectGid = scope.projectGid?.trim() || "";
  const source = async (provider: InventoryRow["provider"], resource: string, label: string,
    read: () => Promise<InventoryRow[]>) => {
    try {
      rows.push(...await read());
    } catch {
      rows.push({ provider, resource: resource || "Unconfigured", kind: "gap", externalId: label,
        accountId: null, write: null, lastUsedAt: null,
        evidence: `${label} could not be completely checked. Check the scope, permissions and provider response.` });
    }
  };
  const unknownRights = { write: null, lastUsedAt: null };
  for (const [route, kind, label] of [
    ["github.member.list", "member", "Organization members"],
    ["github.outside.list", "outside", "Outside collaborators"],
  ] as const) {
    await source("github", org, label, async () => {
      const people = await githubPages(router, { route, pathParams: { org: accountId.parse(org) } },
        pageSize, login, u => u.login.toLowerCase());
      return people.map(u => ({ provider: "github", resource: org, kind, externalId: u.login.toLowerCase(),
        accountId: u.login, ...unknownRights, evidence: `${label} list includes this login.` }));
    });
  }
  await source("github", org, "Pending invitations", async () => {
    const invites = await githubPages(router, { route: "github.invitation.list", pathParams: { org: accountId.parse(org) } },
      pageSize, invitation, i => i.id);
    return invites.map(i => ({ provider: "github", resource: org, kind: "invitation", externalId: i.id,
      accountId: i.login, ...unknownRights, evidence: i.login ? "Pending invitation to this login." : "Pending invitation without a login." }));
  });
  await source("github", org, "Repositories and deploy keys", async () => {
    const repos = await githubPages(router, { route: "github.repo.list", pathParams: { org: accountId.parse(org) },
      query: { type: "all" } }, pageSize, repo, r => r.name.toLowerCase());
    for (const { name } of repos) {
      const resource = `${org}/${name}`;
      await source("github", resource, "Deploy keys", async () => {
        const keys = await githubPages(router, { route: "github.key.list", pathParams: { owner: org, repo: name } },
          pageSize, key, k => k.id);
        checked?.add(resource);
        return keys.map(k => ({ provider: "github", resource, kind: "key", externalId: k.id,
          accountId: typeof k.added_by === "string" ? k.added_by : k.added_by?.login ?? null,
          write: k.read_only === undefined ? null : !k.read_only,
          lastUsedAt: k.last_used ? new Date(k.last_used).toISOString() : null,
          evidence: k.added_by ? "Repository lists this deploy key and its creator." : "Repository lists this deploy key without a creator." }));
      });
    }
    return [];
  });
  await source("clerk", "Target instance", "Clerk accounts", async () => {
    const users = await clerkUsers(router, pageSize);
    return users.map(u => ({ provider: "clerk", resource: "Target instance", kind: "account", externalId: u.id,
      accountId: u.id, ...unknownRights, evidence: u.banned ? "Banned user. Sessions not checked." : "User is listed and not banned." }));
  });
  await source("asana", projectGid, "Private project membership", async () => {
    const raw = body(await router.call({ route: "asana.project.get", pathParams: { project_gid: accountId.parse(projectGid) } }));
    const { data } = complete.extend({ data: project, next_page: z.null().optional() }).parse(raw);
    if (data.gid !== projectGid || new Set(data.members.map(m => m.gid)).size !== data.members.length) {
      throw new Error("Untrusted membership");
    }
    return data.members.map(m => ({ provider: "asana", resource: projectGid, kind: "project", externalId: m.gid,
      accountId: m.gid, ...unknownRights, evidence: "Private project member list includes this account." }));
  });
  return rows;
}

function sampleInventory(checked?: Set<string>): Promise<InventoryRow[]> {
  const world = createWorld();
  const sample: Partial<Record<RouterRequest["route"], unknown>> = {
    "github.member.list": [{ login: "leaver-gh" }, { login: "successor-gh" }],
    "github.outside.list": [{ login: "vendor-gh" }],
    "github.invitation.list": [{ id: 42, login: "contractor-gh" }],
    "github.repo.list": [{ name: "demo-repo" }],
    "github.key.list": Object.entries(world.keys).map(([id, k]) => ({
      id, added_by: k.addedBy, last_used: k.lastUsedAt, read_only: id !== "101",
    })),
    "clerk.user.list": [{ id: "user-leaver", banned: false }, { id: "user-successor", banned: false }],
    "asana.project.get": { data: { gid: world.project.gid, privacy_setting: "private", members: world.project.members.map(gid => ({ gid })) } },
  };
  return readInventory({ async call<T>(request: RouterRequest) {
    return { status: 200, data: sample[request.route] as T };
  } }, { org: "demo-org", projectGid: world.project.gid }, 100, checked);
}

export async function inventory(mode: "simulated" | "live", checked?: Set<string>): Promise<InventoryRow[]> {
  if (mode === "simulated") return sampleInventory(checked);
  const apiKey = process.env.PRODUCK_API_KEY?.trim();
  if (mode !== "live" || process.env.PROVIDER_MODE !== "live" || !apiKey) throw new Error("Live inventory unavailable");
  const url = process.env.PRODUCK_MCP_URL?.trim();
  const transport = createProduckMcpTransport({ apiKey, ...(url ? { url: validateProduckMcpUrl(url) } : {}) });
  try {
    return await readInventory(createRouterClient(transport, { secrets: [apiKey] }), {
      org: process.env.GITHUB_OWNER, projectGid: process.env.ASANA_PROJECT_GID,
    }, 100, checked);
  } finally {
    await transport.close();
  }
}
