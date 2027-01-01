import { requireNoReplacement } from "./replacement-gate";
import { readCase } from "./case-views";
import { snapshotDigest } from "./snapshot";
import { predict } from "../core/simulation";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { AppError } from "../core/api";
import { providers } from "../core/contracts";
import type { SqlClient } from "../db/pool";
import { connectionSchema, discoveredItemSchema, selectIdentity } from "./discovery";
import { buildPlan, type Matches } from "./planner";

const identity = z.object({
  provider: z.enum(providers), providerUserId: z.string().min(1), label: z.string(),
  confidence: z.enum(["exact", "uncertain"]), method: z.enum(["email", "username", "suggested"]),
  confirmed: z.boolean(),
});

async function lockCase(tx: SqlClient, caseId: string) {
  const { rows } = await tx.query("SELECT status, blockers, connections FROM cases WHERE id=$1 FOR UPDATE", [caseId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Case not found.");
  await requireNoReplacement(tx, caseId);
  return rows[0];
}

async function prepare(tx: SqlClient, current: Record<string, unknown>, caseId: string,
  selectedKeyIds: string[], version: number) {
  if (current.status !== "awaiting_approval") throw new AppError("INVALID_STATE", "This case is not awaiting approval.");
  const blockers = z.array(z.string()).parse(current.blockers);
  if (blockers.length) throw new AppError("PLAN_BLOCKED", blockers.join(" "));
  const connections = z.partialRecord(z.enum(providers), connectionSchema).parse(current.connections);
  const people = await tx.query(`SELECT provider, provider_user_id AS "providerUserId", label,
    confidence, match_method AS method, confirmed_by IS NOT NULL AS confirmed
    FROM identities WHERE case_id=$1 AND person_role='leaver'`, [caseId]);
  const candidates = identity.array().parse(people.rows);
  const matches: Matches = {};
  for (const provider of providers) {
    matches[provider] = selectIdentity(candidates.filter(i => i.provider === provider));
  }
  const resources = await tx.query(`SELECT r.id, r.metadata,
    (SELECT id FROM snapshots WHERE resource_id=r.id ORDER BY captured_at DESC, id LIMIT 1) AS snapshot
    FROM resources r WHERE case_id=$1 AND metadata->>'archived' IS DISTINCT FROM 'true'`, [caseId]);
  const items = resources.rows.map(row => ({
    ...discoveredItemSchema.parse(row.metadata), id: z.uuid().parse(row.id),
    snapshotId: z.uuid().nullable().parse(row.snapshot) ?? "",
  }));
  const plan = buildPlan({ caseId, version, items, matches, connections, selectedKeyIds });
  const available = new Set(plan.items.filter(i => i.kind === "deploy_key").map(i => i.id));
  if (selectedKeyIds.some(id => !available.has(id))) throw new AppError("INVALID_INPUT", "Unknown deploy key.");
  if (plan.blockers.length) throw new AppError("PLAN_BLOCKED", plan.blockers.join(" "));
  return plan;
}

export async function savePlan(tx: SqlClient, caseId: string, selectedKeyIds: string[]): Promise<void> {
  const current = await lockCase(tx, caseId);
  const result = await tx.query("SELECT COALESCE(MAX(version),0)+1 AS version FROM plans WHERE case_id=$1", [caseId]);
  const version = z.int().positive().parse(result.rows[0]?.version);
  const plan = await prepare(tx, current, caseId, selectedKeyIds, version);
  await tx.query(`UPDATE plans SET superseded_at=now() WHERE case_id=$1
    AND superseded_at IS NULL AND approved_at IS NULL`, [caseId]);
  const planId = randomUUID();
  await tx.query(`INSERT INTO plans (id, case_id, version, plan_hash, key_choices, warnings)
    VALUES ($1,$2,$3,$4,$5,$6)`,
  [planId, caseId, version, plan.hash, JSON.stringify(plan.selectedKeyIds), JSON.stringify(plan.warnings)]);
  const stepIds = new Map<string, string>();
  for (const step of plan.steps) {
    const stepId = randomUUID();
    await tx.query(`INSERT INTO steps (id, plan_id, resource_id, action_id, position, target_state)
      VALUES ($1,$2,$3,$4,$5,$6)`,
    [stepId, planId, step.itemId, step.target.actionId, step.order, JSON.stringify(step.target)]);
    for (const required of step.dependsOn) {
      await tx.query("INSERT INTO step_dependencies (step_id, depends_on_step_id) VALUES ($1,$2)",
        [stepId, stepIds.get(required)]);
    }
    stepIds.set(step.itemId, stepId);
  }
  const simulation = predict(await readCase(tx, caseId), await snapshotDigest(tx, caseId));
  await tx.query("UPDATE plans SET simulation=$2 WHERE id=$1", [planId, JSON.stringify(simulation)]);
  await tx.query("UPDATE cases SET updated_at=now() WHERE id=$1", [caseId]);
}

export async function approve(tx: SqlClient, planId: string, planHash: string, actor: string): Promise<string> {
  const lookup = await tx.query("SELECT case_id FROM plans WHERE id=$1", [planId]);
  if (!lookup.rows.length) throw new AppError("NOT_FOUND", "Plan not found.");
  const caseId = z.uuid().parse(lookup.rows[0]?.case_id);
  // Lock in the same order as plan replacement, then re-read after any concurrent change.
  const current = await lockCase(tx, caseId);
  const result = await tx.query(`SELECT version, key_choices, approved_at FROM plans WHERE id=$1
    AND case_id=$2 AND plan_hash=$3 AND superseded_at IS NULL FOR UPDATE`, [planId, caseId, planHash]);
  const saved = result.rows[0];
  const changed = new AppError("PLAN_CHANGED", "Review the current plan before approving.");
  if (!saved) throw changed;
  if (saved.approved_at !== null) throw new AppError("INVALID_STATE", "This plan is already approved.");
  const plan = await prepare(tx, current, caseId, z.array(z.string()).parse(saved.key_choices),
    z.int().positive().parse(saved.version));
  if (plan.hash !== planHash) throw changed;
  const view = await readCase(tx, caseId);
  const simulation = view.plan?.simulation;
  if (!simulation || view.plan?.stale) {
    throw new AppError("PLAN_CHANGED", "Simulation is out of date. Rebuild the plan before approval.");
  }

  // The worker executes persisted rows. Check those against the exact steps shown for approval.
  const steps = await tx.query(`SELECT s.resource_id AS "itemId", s.target_state AS target, s.position AS "order",
    s.action_id AS action, s.state, ARRAY(SELECT p.resource_id FROM step_dependencies d
      JOIN steps p ON p.id=d.depends_on_step_id WHERE d.step_id=s.id ORDER BY p.position) AS "dependsOn"
    FROM steps s WHERE s.plan_id=$1 ORDER BY s.position FOR UPDATE`, [planId]);
  const expected = plan.steps.map(step => ({ ...step, action: step.target.actionId, state: "pending" }));
  if (!isDeepStrictEqual(steps.rows, expected)) throw changed;
  await tx.query("UPDATE plans SET approved_at=now(), approved_by=$2 WHERE id=$1", [planId, actor]);
  await tx.query("UPDATE cases SET status=$2, updated_at=now() WHERE id=$1",
    [caseId, expected.length ? "running" : "verifying"]);
  if (!expected.length) {
    await tx.query("INSERT INTO jobs (id, case_id, kind) VALUES ($1,$2,'verify')", [randomUUID(), caseId]);
  }
  return caseId;
}
