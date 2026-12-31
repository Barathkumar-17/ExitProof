import type { AdapterRegistry, Provider, ProviderAdapter } from "../core/contracts";
import { createProduckMcpTransport, createRouterClient, type RouterClient } from "../router";
import { createAsanaAdapter } from "./asana";
import { createClerkAdapter } from "./clerk";
import { createGitHubAdapter } from "./github";

export { createAsanaAdapter, type AsanaAdapterConfig } from "./asana";
export { createClerkAdapter } from "./clerk";
export { createGitHubAdapter, type GitHubAdapterConfig } from "./github";

export type LiveAdaptersEnv = Readonly<Record<string, string | undefined>>;

export function createAvailableLiveAdapters(
  env: LiveAdaptersEnv = process.env,
  routerOverride?: RouterClient,
): Partial<AdapterRegistry> {
  const apiKey = env.PRODUCK_API_KEY?.trim() ?? "";
  if (!routerOverride && !apiKey) {
    throw new Error("Set PRODUCK_API_KEY in ../exitproof-live.env before using live mode.");
  }
  const router =
    routerOverride ??
    createRouterClient(
      createProduckMcpTransport({ apiKey, ...(env.PRODUCK_MCP_URL ? { url: env.PRODUCK_MCP_URL } : {}) }),
      { secrets: [apiKey] },
    );

  const adapters: Partial<AdapterRegistry> = {};
  const owner = env.GITHUB_OWNER?.trim();
  const repo = env.GITHUB_REPO?.trim();
  if (owner && repo) {
    adapters.github = createGitHubAdapter(router, { org: owner, repo });
  }
  adapters.clerk = createClerkAdapter(router);
  const workspaceGid = env.ASANA_WORKSPACE_GID?.trim();
  if (workspaceGid) {
    adapters.asana = createAsanaAdapter(router, { workspaceGid });
  }
  return adapters;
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
