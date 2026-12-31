// Read-only live check for configured providers. Never performs any write.
//   node --env-file=../exitproof-live.env --import tsx scripts/live-check.ts
import { fileURLToPath } from "node:url";
import { ProviderReadError, providers, type AdapterRegistry, type Provider } from "../src/core/contracts";
import { createAvailableLiveAdapters } from "../src/providers";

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
        log(`WARN  ${provider}  connected account is not an admin (planning will be blocked)`);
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
      log(`FAIL  ${provider}  reason=${detail}`);
      failed++;
    }
  }

  return { ok: failed === 0, checked, failed, skipped, warnings };
}

async function main(): Promise<void> {
  let available: Partial<AdapterRegistry>;
  try {
    available = createAvailableLiveAdapters(process.env);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }

  const result = await runLiveCheck(available, {
    github: process.env.GITHUB_LEAVER?.trim() || undefined,
    clerk: process.env.CLERK_TEST_USER_ID?.trim() || undefined,
    asana: process.env.ASANA_TEST_USER_GID?.trim() || undefined,
  });
  if (!result.ok) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  void main();
}
