// Read-only live check for configured providers. Never performs any write.
//   node --env-file=../exitproof-live.env --import tsx scripts/live-check.ts
import { ProviderReadError, providers, type Provider } from "../src/core/contracts";
import { createAvailableLiveAdapters } from "../src/providers";

async function run(): Promise<void> {
  let available: ReturnType<typeof createAvailableLiveAdapters>;
  try {
    available = createAvailableLiveAdapters(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }

  const leaverIds: Record<Provider, string | undefined> = {
    github: process.env.GITHUB_LEAVER?.trim() || undefined,
    clerk: process.env.CLERK_TEST_USER_ID?.trim() || undefined,
    asana: process.env.ASANA_TEST_USER_GID?.trim() || undefined,
  };

  for (const provider of providers) {
    const adapter = available[provider];
    if (!adapter) {
      console.log(`SKIP  ${provider}  (adapter not configured yet)`);
      continue;
    }
    try {
      const conn = await adapter.checkConnection();
      console.log(`OK    ${provider}  connected=${conn.connectedLabel} admin=${conn.isAdmin}`);
      const leaverId = leaverIds[provider];
      if (!leaverId) {
        console.log(`SKIP  ${provider} discover  (no test leaver ID set)`);
        continue;
      }
      const items = await adapter.discover({ leaverId, successorId: null });
      console.log(`LIST  ${provider}  items=${items.length}`);
      for (const item of items) {
        console.log(`      - ${item.kind}:${item.externalId}  ownership=${item.ownership}  ${item.label}`);
      }
    } catch (error) {
      const detail = error instanceof ProviderReadError ? error.reason : "unavailable";
      console.log(`FAIL  ${provider}  reason=${detail}`);
      process.exitCode = 1;
    }
  }
}

void run();
