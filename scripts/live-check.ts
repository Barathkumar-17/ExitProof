// Read-only live check for configured providers. Never performs any write.
//   node --env-file=../exitproof-live.env --import tsx scripts/live-check.ts
import { fileURLToPath } from "node:url";
import { ProviderReadError, providers, type AdapterRegistry, type Provider } from "../src/core/contracts";
import { createAdaptersFromRouter, validateProduckMcpUrl } from "../src/providers";
import { createProduckMcpTransport, createRouterClient, redactSecrets, RouterError, type RouterClient, type RouterRequest } from "../src/router";

export type LiveCheckResult = Readonly<{
  ok: boolean;
  checked: number;
  failed: number;
  skipped: number;
  warnings: number;
}>;

export async function runLiveCheck(
  available: Partial<AdapterRegistry>,
  leaverIds: Partial<Record<Provider, string | undefined>>,
  log: (line: string) => void = (line) => console.log(line),
): Promise<LiveCheckResult> {
  let checked = 0;
  let failed = 0;
  let skipped = 0;
  let warnings = 0;

  for (const provider of providers) {
    const adapter = available[provider];
    if (!adapter) {
      log(`SKIP  ${provider}  (adapter not configured yet)`);
      skipped++;
      continue;
    }
    checked++;
    try {
      const conn = await adapter.checkConnection();
      log(`OK    ${provider}  connected=${conn.connectedLabel} admin=${conn.isAdmin}`);
      if (!conn.isAdmin) {
        const reason = provider === "asana" ? "connected account is not an active project owner" : "connected account is not an admin";
        log(`WARN  ${provider}  ${reason} (planning will be blocked)`);
        warnings++;
      }
      const leaverId = leaverIds[provider];
      if (!leaverId) {
        log(`SKIP  ${provider} discover  (no test leaver ID set)`);
        continue;
      }
      if (conn.connectedUserId.toLowerCase() === leaverId.toLowerCase()) {
        log(`WARN  ${provider}  test leaver matches the connected admin account`);
        warnings++;
      }
      const items = await adapter.discover({ leaverId, successorId: null });
      log(`LIST  ${provider}  items=${items.length}`);
      for (const item of items) {
        log(`      - ${item.kind}:${item.externalId}  ownership=${item.ownership}  ${item.label}`);
      }
    } catch (error) {
      const detail = error instanceof ProviderReadError ? error.reason : "unavailable";
      const extra =
        error instanceof RouterError
          ? ` code=${error.code} msg=${redactSecrets(error.message).slice(0, 100)}`
          : error instanceof Error && !(error instanceof ProviderReadError)
            ? ` msg=${redactSecrets(error.message).slice(0, 100)}`
            : "";
      log(`FAIL  ${provider}  reason=${detail}${extra}`);
      failed++;
    }
  }

  return { ok: failed === 0, checked, failed, skipped, warnings };
}

export async function diagnoseReadRoutes(
  router: RouterClient,
  env: Readonly<Record<string, string | undefined>>,
  log: (line: string) => void = (line) => console.log(line),
): Promise<void> {
  const owner = env.GITHUB_OWNER?.trim();
  const repo = env.GITHUB_REPO?.trim();
  const leaver = env.GITHUB_LEAVER?.trim();
  const clerkUserId = env.CLERK_TEST_USER_ID?.trim();
  const workspaceGid = env.ASANA_WORKSPACE_GID?.trim();
  const projectGid = env.ASANA_PROJECT_GID?.trim();
  const taskGid = env.ASANA_TEST_TASK_GID?.trim();

  const checks: RouterRequest[] = [
    { route: "github.me" },
    ...(owner && repo ? [{ route: "github.repo.get" as const, pathParams: { owner, repo } }] : []),
    ...(owner && leaver ? [{ route: "github.member.get" as const, pathParams: { org: owner, username: leaver } }] : []),
    ...(owner && repo ? [{ route: "github.key.list" as const, pathParams: { owner, repo }, query: { per_page: 1 } }] : []),
    { route: "clerk.user.list", query: { limit: 1 } },
    ...(clerkUserId ? [{ route: "clerk.user.get" as const, pathParams: { user_id: clerkUserId } }] : []),
    { route: "asana.user.get", pathParams: { user_gid: "me" } },
    ...(workspaceGid
      ? [{
          route: "asana.workspace.members" as const,
          pathParams: { workspace_gid: workspaceGid },
          query: { limit: 100, opt_fields: "gid,is_active,is_admin,user.gid,user.name,user.email" },
        }]
      : []),
    ...(projectGid
      ? [{
          route: "asana.project.get" as const,
          pathParams: { project_gid: projectGid },
          query: { opt_fields: "gid,name,privacy_setting,owner.gid,members.gid" },
        }]
      : []),
    ...(taskGid ? [{ route: "asana.task.get" as const, pathParams: { task_gid: taskGid } }] : []),
  ];

  log("MCP execute read-route diagnostics (read-only, no secrets or values printed):");
  for (const req of checks) {
    try {
      const res = await router.call(req);
      const shape = Array.isArray(res.data)
        ? `array:${res.data.length}`
        : res.data && typeof res.data === "object"
          ? `keys:${Object.keys(res.data as Record<string, unknown>).slice(0, 6).join(",")}`
          : typeof res.data;
      log(`  ${res.status >= 200 && res.status < 300 ? "PASS" : "FAIL"}  ${req.route}  status=${res.status}${res.truncated ? " TRUNCATED" : ""}  ${shape}`);
    } catch (error) {
      const code = error instanceof RouterError ? error.code : "unknown";
      const raw = error instanceof Error ? error.message : String(error);
      const secrets = env.PRODUCK_API_KEY ? [env.PRODUCK_API_KEY] : [];
      const safe = redactSecrets(raw, secrets).slice(0, 120);
      log(`  FAIL  ${req.route}  status=router_error code=${code} detail=${safe}`);
    }
  }
}

async function main(): Promise<void> {
  const apiKey = process.env.PRODUCK_API_KEY?.trim() ?? "";
  if (!apiKey) {
    console.error("Set PRODUCK_API_KEY in ../exitproof-live.env before using live mode.");
    process.exitCode = 1;
    return;
  }
  const mcpUrl = process.env.PRODUCK_MCP_URL?.trim();
  const validatedUrl = mcpUrl ? validateProduckMcpUrl(mcpUrl) : undefined;
  const transport = createProduckMcpTransport({ apiKey, ...(validatedUrl ? { url: validatedUrl } : {}) });
  const router = createRouterClient(transport, { secrets: [apiKey] });

  try {
    if (process.argv.includes("--diagnose")) {
      await diagnoseReadRoutes(router, process.env);
      return;
    }
    const available = createAdaptersFromRouter(router, process.env);
    const result = await runLiveCheck(available, {
      github: process.env.GITHUB_LEAVER?.trim() || undefined,
      clerk: process.env.CLERK_TEST_USER_ID?.trim() || undefined,
      asana: process.env.ASANA_TEST_USER_GID?.trim() || undefined,
    });
    if (!result.ok) {
      console.log("\nTip: run with --diagnose to see exact per-route MCP execute statuses.");
      process.exitCode = 1;
    }
  } finally {
    await transport.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  void main();
}
