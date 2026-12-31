import { isDeepStrictEqual } from "node:util";
import { predict } from "../core/simulation";
import { snapshotDigest } from "./snapshot";
import { simulationSchema } from "../core/prediction";
import { z } from "zod";
import {
  AppError, caseSummarySchema, caseViewSchema, reportSchema, SCOPE_NOTE,
  type CaseSummary, type CaseView, type ReportView,
} from "../core/api";
import type { SqlClient } from "../db/pool";

const active = "r.metadata->>'archived' IS DISTINCT FROM 'true'";
const latest = `LEFT JOIN LATERAL (
  SELECT verdict, reason, evidence, checked_at FROM verifications
  WHERE resource_id = r.id ORDER BY checked_at DESC, id DESC LIMIT 1
) v ON true`;

// Timestamps inside JSON aggregates must use UTC even if the database session does not.
function utc(column: string) {
  return `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
}

export async function listCases(tx: SqlClient): Promise<CaseSummary[]> {
  const { rows } = await tx.query(`
    SELECT c.id, c.leaver->>'name' AS "leaverName", c.status, ${utc("c.created_at")} AS "createdAt",
      count(*) FILTER (WHERE v.verdict IN ('still_open', 'unknown'))::int AS "openGaps",
      ${utc("max(v.checked_at)")} AS "lastCheckedAt"
    FROM cases c
    LEFT JOIN resources r ON r.case_id = c.id AND ${active}
    ${latest}
    GROUP BY c.id ORDER BY c.created_at DESC, c.id`);
  return caseSummarySchema.array().parse(rows);
}

const identities = `
  SELECT jsonb_agg(jsonb_build_object(
    'id', id, 'role', person_role, 'provider', provider, 'label', label,
    'confidence', confidence, 'confirmed', confirmed_by IS NOT NULL OR
      (confidence = 'exact' AND exact_matches = 1 AND confirmations = 0)
  ) ORDER BY provider, person_role, id)
  FROM (
    SELECT *, count(*) FILTER (WHERE confidence = 'exact') OVER candidates AS exact_matches,
      count(confirmed_by) OVER candidates AS confirmations
    FROM identities WHERE case_id = c.id
    WINDOW candidates AS (PARTITION BY provider, person_role)
  ) matches`;

const items = `
  SELECT jsonb_agg(jsonb_build_object(
    'id', r.id, 'provider', r.provider, 'kind', r.kind, 'actionId', r.metadata->'target'->>'actionId',
    'capturedAt', ${utc("(SELECT max(captured_at) FROM snapshots WHERE resource_id=r.id)")},
    'label', r.metadata->>'label', 'ownership', r.metadata->>'ownership',
    'lastUsedAt', r.metadata->'lastUsedAt', 'warnings', r.metadata->'warnings',
    'result', CASE WHEN v.verdict IS NOT NULL THEN jsonb_build_object(
      'verdict', v.verdict, 'reason', v.reason, 'evidence', v.evidence, 'checkedAt', ${utc("v.checked_at")}
    ) END
  ) ORDER BY r.provider, r.kind, r.external_id)
  FROM resources r ${latest} WHERE r.case_id = c.id AND ${active}`;

const steps = `
  SELECT jsonb_agg(jsonb_build_object(
    'id', s.id, 'itemId', r.id, 'provider', r.provider, 'actionId', s.action_id,
    'label', r.metadata->>'label', 'order', s.position, 'state', s.state,
    'reason', s.reason, 'attempts', s.attempts, 'updatedAt', ${utc("s.updated_at")},
    'nextRunAt', CASE WHEN s.state IN ('retry_wait','needs_check') THEN ${utc("s.next_run_at")} END
  ) ORDER BY s.position, s.id)
  FROM steps s JOIN resources r ON r.id = s.resource_id
  WHERE s.plan_id = p.id AND r.case_id = c.id AND ${active}`;

export async function readCase(tx: SqlClient, id: string): Promise<CaseView> {
  if (!z.uuid().safeParse(id).success) throw new AppError("NOT_FOUND", "Case not found.");
  // One statement keeps the status, plan and results on the same snapshot while workers run.
  const { rows } = await tx.query(`
    SELECT p.simulation, c.id, c.status, c.leaver, c.successor, c.blockers,
      ${utc("c.created_at")} AS "createdAt", ${utc("c.updated_at")} AS "updatedAt",
      COALESCE((${identities}), '[]') AS identities, COALESCE((${items}), '[]') AS items,
      CASE WHEN p.id IS NOT NULL THEN jsonb_build_object(
        'id', p.id, 'version', p.version, 'hash', p.plan_hash, 'selectedKeyIds', p.key_choices,
        'warnings', p.warnings, 'approvedAt', ${utc("p.approved_at")}, 'approvedBy', p.approved_by
      ) END AS plan,
      COALESCE((${steps}), '[]') AS steps
    FROM cases c LEFT JOIN plans p ON p.case_id = c.id AND p.superseded_at IS NULL
    WHERE c.id = $1`, [id]);
  if (!rows.length) throw new AppError("NOT_FOUND", "Case not found.");
  const view = caseViewSchema.parse(rows[0]);
  if (view.plan) {
    const stored = simulationSchema.safeParse(rows[0]?.simulation);
    if (stored.success) view.plan.simulation = stored.data;
    view.plan.stale = !stored.success || stored.data.planHash !== view.plan.hash ||
      (!view.plan.approvedAt && (stored.data.snapshot !== await snapshotDigest(tx, id) ||
        !isDeepStrictEqual(stored.data, predict(view, stored.data.snapshot))));
  }
  return view;
}

export async function readReport(tx: SqlClient, id: string): Promise<ReportView> {
  const view = await readCase(tx, id);
  const counts = { closed: 0, still_open: 0, unknown: 0 };
  for (const item of view.items) if (item.result) counts[item.result.verdict]++;
  return reportSchema.parse({
    caseId: view.id, status: view.status, leaverName: view.leaver.name,
    approvedBy: view.plan?.approvedBy ?? null, approvedAt: view.plan?.approvedAt ?? null,
    counts, items: view.items, scope: SCOPE_NOTE, generatedAt: new Date().toISOString(),
  });
}
