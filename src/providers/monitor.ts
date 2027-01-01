import type { StateReader } from "../core/contracts";
import { actions } from "../core/contracts";
import { createProduckMcpTransport, createRouterClient, getAllowedRoute, isRateLimitResponse,
  type RouterClient, type RouterRequest, type RouterResponse } from "../router";
import { createAdaptersFromRouter, validateProduckMcpUrl } from "./index";

export function budgetedReads(client: RouterClient, reserve: () => Promise<void>, slow: (delay: number) => void): RouterClient {
  return {
    async call<T>(request: RouterRequest): Promise<RouterResponse<T>> {
      const spec = getAllowedRoute(request.route);
      if (!spec || spec.write || spec.method !== "GET" || request.body !== undefined) throw new Error("Read only");
      await reserve();
      const res = await client.call<T>(request);
      if (isRateLimitResponse(res.status, res.headers, res.data)) slow(res.afterMs ?? 60000);
      return res;
    },
  };
}

export function liveMonitor(reserve: () => Promise<void>, slow: (delay: number) => void): StateReader {
  return {
    async observe(target) {
      const apiKey = process.env.PRODUCK_API_KEY?.trim();
      if (process.env.PROVIDER_MODE !== "live" || !apiKey) return { kind: "inconclusive", reason: "unavailable" };
      const url = process.env.PRODUCK_MCP_URL?.trim();
      const transport = createProduckMcpTransport({ apiKey, ...(url ? { url: validateProduckMcpUrl(url) } : {}) });
      try {
        const router = budgetedReads(createRouterClient(transport, { secrets: [apiKey] }), reserve, slow);
        const adapter = createAdaptersFromRouter(router)[actions[target.actionId].provider];
        if (!adapter) return { kind: "inconclusive", reason: "unavailable" };
        return await adapter.observe(target);
      } finally { await transport.close(); }
    },
  };
}
