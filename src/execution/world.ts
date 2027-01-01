import { z } from "zod";
import { actions, type AdapterRegistry, type ClaimedStep } from "../core/contracts";
import { transaction, type Database } from "../db/pool";
import { createSimulatedAdapters, createWorld } from "../simulator";

const assignment = z.object({ title: z.string(), assignee: z.string() });
const worldSchema = z.object({
  member: z.boolean(), banned: z.boolean(),
  project: z.object({
    gid: z.string().min(1), private: z.boolean(), ownerGid: z.string().min(1),
    connectedActive: z.boolean(), members: z.array(z.string().min(1)),
  }),
  keys: z.record(z.string(), z.object({
    title: z.string(), publicKey: z.string().optional(), readOnly: z.boolean().optional(), addedBy: z.string().nullable(), lastUsedAt: z.string().nullable(),
  })),
  issues: z.record(z.string(), assignment), tasks: z.record(z.string(), assignment),
  writes: z.array(z.string()),
});

export async function simulatedCase(db: Database, caseId: string, initialize: boolean,
  step?: ClaimedStep): Promise<AdapterRegistry> {
  const world = await transaction(db, async tx => {
    if (initialize) {
      await tx.query("INSERT INTO simulator_worlds VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [caseId, JSON.stringify(createWorld())]);
    }
    const { rows } = await tx.query("SELECT world FROM simulator_worlds WHERE case_id=$1", [caseId]);
    return worldSchema.parse(rows[0]?.world);
  });
  const registry = createSimulatedAdapters(world);
  if (step) {
    const provider = actions[step.target.actionId].provider;
    // Serialize changes to one case's JSON document. Another worker might have
    // changed a different resource since this worker's initial observation.
    registry[provider].apply = target => transaction(db, async tx => {
      const { rows } = await tx.query("SELECT world FROM simulator_worlds WHERE case_id=$1 FOR UPDATE", [caseId]);
      const current = worldSchema.parse(rows[0]?.world);
      const adapters = createSimulatedAdapters(current, async updated => {
        const result = await tx.query(`UPDATE simulator_worlds SET world=$1 WHERE case_id=$2
          AND EXISTS (SELECT 1 FROM steps s JOIN plans p ON p.id=s.plan_id
            WHERE s.id=$3 AND p.case_id=$2 AND p.approved_at IS NOT NULL AND p.superseded_at IS NULL
              AND s.state='running' AND s.lease_version=$4 AND s.lease_until>clock_timestamp()
              AND s.target_state=$5::jsonb FOR UPDATE OF s) RETURNING case_id`,
        [JSON.stringify(updated), caseId, step.id, step.leaseVersion, JSON.stringify(target)]);
        if (!result.rows.length) throw new Error("Simulation lost its lease");
      });
      return adapters[provider].apply(target);
    });
  }
  return registry;
}
