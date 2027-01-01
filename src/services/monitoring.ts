import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError } from "../core/api";
import { monitorViewSchema, scheduleSchema, type MonitorView } from "../core/monitor";
import { transaction, type Database, type SqlClient } from "../db/pool";

export const dailyBudget = 500;
export const utcDay = "(clock_timestamp() AT TIME ZONE 'UTC')::date";

export async function enroll(tx: SqlClient, caseId: string, resourceId: string, verdict: "closed" | "unknown" | "still_open") {
  if (verdict !== "closed") {
    await tx.query(`UPDATE monitor_checks SET alert=$2, last_checked=clock_timestamp(), lease=NULL,expires=NULL
      WHERE resource_id=$1 AND case_id=$3`, [resourceId, verdict === "unknown" ? "unknown" : "returned", caseId]);
    return;
  }
  await tx.query("INSERT INTO monitor_settings(case_id) VALUES ($1) ON CONFLICT DO NOTHING", [caseId]);
  await tx.query(`INSERT INTO monitor_checks(case_id,resource_id,due,last_checked)
    SELECT case_id,$2::uuid,clock_timestamp()+minutes*interval '1 minute' * (0.5+abs(hashtext($2::uuid::text)::bigint % 500)/1000.0),clock_timestamp()
    FROM monitor_settings WHERE case_id=$1
    ON CONFLICT(resource_id) DO UPDATE SET alert=NULL,last_checked=clock_timestamp(),due=excluded.due,lease=NULL,expires=NULL`,
    [caseId, resourceId]);
}

function iso(value: unknown) { return value ? z.coerce.date().parse(value).toISOString() : null; }
export async function monitoring(db: Database): Promise<MonitorView> {
  return transaction(db, async tx => {
    const usage = await tx.query(`SELECT used FROM monitor_usage WHERE day=${utcDay}`);
    const rows = await tx.query(`SELECT m.case_id, m.minutes, m.paused, c.leaver->>'name' AS leaver,
      r.id, r.metadata->>'label' AS label, q.alert, q.last_checked,
      (SELECT count(*)::int FROM resources g WHERE g.case_id=c.id AND g.metadata->>'archived' IS DISTINCT FROM 'true'
        AND COALESCE((SELECT v.verdict FROM verifications v WHERE v.resource_id=g.id ORDER BY v.checked_at DESC, v.id DESC LIMIT 1),'unknown')<>'closed') AS gaps,
      greatest(q.due,d.until_at,CASE WHEN COALESCE((SELECT used FROM monitor_usage WHERE day=${utcDay}),0)>=${dailyBudget}
        THEN ((${utcDay}+1)::timestamp AT TIME ZONE 'UTC') END) AS due
      FROM monitor_settings m JOIN cases c ON c.id=m.case_id JOIN monitor_checks q ON q.case_id=c.id
      JOIN resources r ON r.id=q.resource_id LEFT JOIN monitor_cooldowns d ON d.provider=r.provider
      ORDER BY c.created_at DESC, r.id`);
    const items = new Map<string, MonitorView["items"][number]>();
    for (const row of rows.rows) {
      const caseId = z.uuid().parse(row.case_id);
      const item: MonitorView["items"][number] = items.get(caseId) ?? {
        caseId, leaver: z.string().parse(row.leaver), minutes: z.int().parse(row.minutes),
        paused: z.boolean().parse(row.paused), gaps: z.int().parse(row.gaps), last: null, next: null, alerts: [],
      };
      const last = iso(row.last_checked), next = iso(row.due);
      if (last && (!item.last || item.last < last)) item.last = last;
      if (!item.paused && next && (!item.next || item.next > next)) item.next = next;
      if (row.alert && last) item.alerts.push({ itemId: z.uuid().parse(row.id), label: z.string().parse(row.label),
        status: z.enum(["returned", "unknown"]).parse(row.alert), time: last });
      items.set(caseId, item);
    }
    return monitorViewSchema.parse({ enabled: true, budget: dailyBudget, used: usage.rows[0]?.used ?? 0, items: [...items.values()] });
  });
}

export async function schedule(db: Database, input: z.infer<typeof scheduleSchema>, actor: string) {
  const { caseId, minutes, paused } = scheduleSchema.parse(input);
  await transaction(db, async tx => {
    await tx.query("SELECT id FROM cases WHERE id=$1 FOR UPDATE", [caseId]);
    const saved = await tx.query("UPDATE monitor_settings SET minutes=$2,paused=$3 WHERE case_id=$1 RETURNING case_id", [caseId, minutes, paused]);
    if (!saved.rows.length) throw new AppError("NOT_FOUND", "Monitoring schedule not found.");
    await tx.query(`UPDATE monitor_checks SET lease=NULL,expires=NULL,
      due=clock_timestamp()+$2::int*interval '1 minute'*(0.5+abs(hashtext(resource_id::text)::bigint % 500)/1000.0)
      WHERE case_id=$1`, [caseId, minutes]);
    await tx.query("INSERT INTO events(id,case_id,type,actor,details) VALUES($1,$2,'monitor.schedule',$3,$4)",
      [randomUUID(), caseId, actor, JSON.stringify({ paused, minutes })]);
  });
}
