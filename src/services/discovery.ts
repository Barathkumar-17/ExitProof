import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { createCaseSchema } from "../core/api";
import {
  actions, providers, ProviderReadError, targetSchema,
  type AdapterRegistry, type DiscoveredItem, type IdentityMatch, type Provider,
} from "../core/contracts";
import { transaction, type Database, type SqlClient } from "../db/pool";
import type { Job, PostgresStore } from "../db/store";
import { StaleLease } from "../db/lease";
import { planningBlockers, relevantItem, sameAccount, type Connections, type Matches } from "./planner";

const id = z.string().min(1);
export const connectionSchema = z.object({
  connectedUserId: id, connectedLabel: z.string(), isAdmin: z.boolean(),
});
export const discoveredItemSchema = z.object({
  kind: z.enum(["membership", "account", "deploy_key", "issue", "task"]),
  externalId: id, label: z.string(), ownership: z.enum(["leaver", "unknown"]),
  originalOwner: id.nullable(), lastUsedAt: z.iso.datetime().nullable(),
  warnings: z.array(z.string()), blocker: z.string().nullable(), target: targetSchema,
});
const matchSchema = z.object({
  providerUserId: id, label: z.string(), confidence: z.enum(["exact", "uncertain"]),
  method: z.enum(["email", "username", "suggested"]),
});
const savedIdentity = z.object({
  id: z.uuid(), provider: z.enum(providers), person_role: z.enum(["leaver", "successor"]),
  provider_user_id: id, confirmed_by: id.nullable(),
});
type Candidate = IdentityMatch & { confirmed: boolean };
type Identity = Candidate & {
  id: string; provider: Provider; role: "leaver" | "successor"; confirmedBy: string | null;
};

export function selectIdentity(candidates: Candidate[]) {
  const confirmed = candidates.filter(match => match.confirmed);
  const choices = confirmed.length ? confirmed : candidates.filter(match => match.confidence === "exact");
  return choices.length === 1 ? choices[0] : undefined;
}

async function collect(db: Database, caseId: string, adapters: AdapterRegistry) {
  const { people, previous } = await transaction(db, async tx => {
    const record = await tx.query("SELECT leaver, successor FROM cases WHERE id=$1 AND status='discovering'", [caseId]);
    const saved = await tx.query("SELECT * FROM identities WHERE case_id=$1", [caseId]);
    return { people: createCaseSchema.parse(record.rows[0]), previous: savedIdentity.array().parse(saved.rows) };
  });
  const connections: Connections = {};
  const matches: Matches = {};
  const identities: Identity[] = [];
  const items: DiscoveredItem[] = [];
  for (const provider of providers) {
    const adapter = adapters[provider];
    connections[provider] = connectionSchema.parse(await adapter.checkConnection());
    for (const role of ["leaver", "successor"] as const) {
      const candidates = matchSchema.array().parse(await adapter.findPerson(people[role]));
      for (const candidate of candidates) {
        const prior = previous.find(row => row.provider === provider && row.person_role === role
          && sameAccount(provider, row.provider_user_id, candidate.providerUserId));
        const confirmedBy = prior?.confirmed_by ?? null;
        identities.push({ ...candidate, role, provider, id: prior?.id ?? randomUUID(),
          confirmedBy, confirmed: confirmedBy !== null });
      }
    }
    const leaver = selectIdentity(identities.filter(i => i.provider === provider && i.role === "leaver"));
    if (!leaver) continue;
    matches[provider] = leaver;
    const successor = selectIdentity(identities.filter(i => i.provider === provider && i.role === "successor"));
    const successorId = sameAccount(provider, leaver.providerUserId, successor?.providerUserId) ? null : successor?.providerUserId ?? null;
    const discovered = await adapter.discover({ leaverId: leaver.providerUserId, successorId });
    for (const item of discoveredItemSchema.array().parse(discovered)) {
      const action = actions[item.target.actionId];
      if (action.provider !== provider) throw new Error("Service mismatch");
      if (!relevantItem(item, matches)) continue;
      if (item.kind === "deploy_key" && !item.originalOwner) item.ownership = "unknown";
      if (action.phase === "handover" && !successorId) item.blocker ??= "Confirm a different successor for this item.";
      items.push(item);
    }
  }
  return { connections, identities, items, blockers: planningBlockers(matches, connections) };
}

async function persist(tx: SqlClient, caseId: string, result: Awaited<ReturnType<typeof collect>>) {
  const updated = await tx.query(`UPDATE cases SET connections=$2, blockers=$3,
    status='awaiting_approval', updated_at=now() WHERE id=$1 AND status='discovering' RETURNING id`,
  [caseId, JSON.stringify(result.connections), JSON.stringify(result.blockers)]);
  if (!updated.rows.length) throw new StaleLease();
  await tx.query("DELETE FROM identities WHERE case_id=$1", [caseId]);
  for (const i of result.identities) {
    await tx.query(`INSERT INTO identities
      (id, case_id, person_role, provider, provider_user_id, label, confidence, match_method, confirmed_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [i.id, caseId, i.role, i.provider, i.providerUserId, i.label, i.confidence, i.method, i.confirmedBy]);
  }
  // Superseded plans still reference resources that no longer appear in discovery.
  await tx.query(`UPDATE resources SET metadata=metadata || '{"archived":true}'::jsonb WHERE case_id=$1`, [caseId]);
  for (const item of result.items) {
    const metadata = JSON.stringify(item);
    const resource = await tx.query(`INSERT INTO resources (id, case_id, provider, kind, external_id, metadata)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (case_id,provider,kind,external_id)
      DO UPDATE SET metadata=EXCLUDED.metadata RETURNING id`,
    [randomUUID(), caseId, actions[item.target.actionId].provider, item.kind, item.externalId, metadata]);
    await tx.query(`INSERT INTO snapshots (id, resource_id, original_owner, response_hash) VALUES ($1,$2,$3,$4)`,
      [randomUUID(), resource.rows[0]?.id, item.originalOwner, createHash("sha256").update(metadata).digest("hex")]);
  }
}

export function failDiscovery(store: PostgresStore, job: Job, error?: unknown): Promise<void> {
  const reason = error instanceof ProviderReadError ? `${error.provider} (${error.reason})` : "a service or its response";
  return store.saveJob(job, "failed", {
    async persist(tx) {
      const blockers = [`Discovery failed. Check ${reason} and try discovery again.`];
      const updated = await tx.query(`UPDATE cases SET blockers=$2, status='awaiting_approval',
        updated_at=now() WHERE id=$1 AND status='discovering' RETURNING id`, [job.caseId, JSON.stringify(blockers)]);
      if (!updated.rows.length) throw new StaleLease();
    },
  });
}

export async function runDiscovery(db: Database, store: PostgresStore, job: Job, adapters: AdapterRegistry): Promise<void> {
  try {
    const result = await collect(db, job.caseId, adapters);
    await store.saveJob(job, "done", { persist: tx => persist(tx, job.caseId, result) });
  } catch (error) {
    if (error instanceof StaleLease) throw error;
    await failDiscovery(store, job, error);
  }
}
