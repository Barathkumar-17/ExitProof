import type { AdapterRegistry, Provider, ProviderAdapter } from "../core/contracts";
import { createProduckMcpTransport, createRouterClient, type RouterClient } from "../router";
import { createAsanaAdapter } from "./asana";
import { createClerkAdapter } from "./clerk";
import { createGitHubAdapter } from "./github";

export { createAsanaAdapter, type AsanaAdapterConfig } from "./asana";
export { createClerkAdapter } from "./clerk";
export {
  ATLAS_EXAMPLE,
  ATLAS_EXAMPLE_DRAFT,
  ATLAS_EXAMPLE_ROUTES,
  ATLAS_EXAMPLE_SERVICE,
  CONNECTOR_INTERPRETER_VERSION,
  createAtlasExampleReader,
  runConnectorChecks,
  runConnectorScan,
  validateConnectorDraft,
  type ConnectorCheckResult,
  type ConnectorReader,
  type ConnectorRunOptions,
  type ConnectorScanResult,
  type ValidatedConnectorMapping,
} from "./connector";
export { createGitHubAdapter, type GitHubAdapterConfig } from "./github";

export type LiveAdaptersEnv = Readonly<Record<string, string | undefined>>;

export function validateProduckMcpUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const isLocalHttp =
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "[::1]");
  if (parsed.protocol !== "https:" && !isLocalHttp) {
    throw new Error("PRODUCK_MCP_URL must use https:// (or http:// on localhost for tests).");
  }
  return parsed.toString();
}

export function createAdaptersFromRouter(
  router: RouterClient,
  env: LiveAdaptersEnv = process.env,
): Partial<AdapterRegistry> {
  const adapters: Partial<AdapterRegistry> = {};
  const owner = env.GITHUB_OWNER?.trim();
  const repo = env.GITHUB_REPO?.trim();
  if (owner && repo) {
    adapters.github = createGitHubAdapter(router, { org: owner, repo });
  }
  adapters.clerk = createClerkAdapter(router);
  const workspaceGid = env.ASANA_WORKSPACE_GID?.trim();
  const projectGid = env.ASANA_PROJECT_GID?.trim();
  const adminUserGid = env.ASANA_ADMIN_GID?.trim();
  if (workspaceGid && projectGid) {
    adapters.asana = createAsanaAdapter(router, {
      workspaceGid,
      projectGid,
      ...(adminUserGid ? { adminUserGid } : {}),
    });
  }
  return adapters;
}

export function createAvailableLiveAdapters(
  env: LiveAdaptersEnv = process.env,
  routerOverride?: RouterClient,
): Partial<AdapterRegistry> {
  if (routerOverride) return createAdaptersFromRouter(routerOverride, env);
  const apiKey = env.PRODUCK_API_KEY?.trim() ?? "";
  if (!apiKey) {
    throw new Error("Set PRODUCK_API_KEY in ../exitproof-live.env before using live mode.");
  }
  const mcpUrl = env.PRODUCK_MCP_URL?.trim();
  const validatedUrl = mcpUrl ? validateProduckMcpUrl(mcpUrl) : undefined;
  const router = createRouterClient(
    createProduckMcpTransport({ apiKey, ...(validatedUrl ? { url: validatedUrl } : {}) }),
    { secrets: [apiKey] },
  );
  return createAdaptersFromRouter(router, env);
}

export function createLiveAdapters(): AdapterRegistry {
  const available = createAvailableLiveAdapters(process.env);
  const missing: Provider[] = (["github", "clerk", "asana"] as const).filter((p) => !available[p]);
  if (missing.length > 0) {
    throw new Error(`Live adapters not configured yet (${missing.join(", ")}). Set PROVIDER_MODE=simulated.`);
  }
  return available as AdapterRegistry;
}

export type { ProviderAdapter };
