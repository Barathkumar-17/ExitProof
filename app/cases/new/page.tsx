import { pageAdmin } from "../../../src/web/page-guard";
import { notFound } from "next/navigation";
import { AppError, createCaseSchema } from "../../../src/core/api";
import { scheduleSchema } from "../../../src/core/monitor";
import { getCaseService } from "../../../src/services";
import { scanService } from "../../../src/services/scans";
import { scanSchema } from "../../../src/core/scan";
import { providerNames } from "../../../src/web/labels";
import { formatTime } from "../../../src/web/view";
import { AccessDenied } from "../../../src/web/ui/access-denied";
import { NewCaseForm } from "../../../src/web/ui/new-case-form";

export const metadata = { title: "Offboard someone" };

type Search = Record<string, string | string[] | undefined>;

async function priorPeople({ from, scan, finding }: Search) {
  if (from === undefined) return;
  const id = scheduleSchema.shape.caseId.safeParse(from);
  if (!id.success || scan !== undefined || finding !== undefined) notFound();
  try {
    const view = await getCaseService().get(id.data);
    if (view.status !== "complete" && view.status !== "complete_with_gaps") notFound();
    return createCaseSchema.parse({ leaver: view.leaver, successor: view.successor });
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

async function findingSource({ scan, finding }: Search) {
  if (scan === undefined && finding === undefined) return null;
  const id = scanSchema.shape.id.safeParse(scan);
  if (!id.success || typeof finding !== "string" || !/^\d{1,9}$/.test(finding)) notFound();
  const service = scanService();
  const { scans, roster } = await service.list();
  if (scans[0]?.id !== id.data) return "stale";
  const snapshot = await service.get(id.data);
  const item = snapshot.findings[Number(finding)];
  if (item?.status !== "ghost" || !item.accountId) notFound();
  const normalized = (value: string) => item.provider === "github" ? value.toLowerCase() : value;
  const account = normalized(item.accountId);
  if (roster.some(person => normalized(person[item.provider]) === account)) return "stale";
  return { item, checked: snapshot.createdAt };
}

export default async function NewCasePage({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const query = await searchParams;
  const initial = await priorPeople(query);
  const source = await findingSource(query);
  if (source === "stale") return (
    <>
      <h1>Review the latest scan</h1>
      <p className="mt-3">The scan or roster has changed. <a href="/scans" className="font-semibold underline">Check current findings</a> before you continue.</p>
    </>
  );
  return (
    <NewCaseForm key={String(query.from ?? query.finding ?? "new")} initial={initial} simulated={process.env.PROVIDER_MODE !== "live"}
      githubUsername={source?.item.provider === "github" ? source.item.accountId ?? undefined : undefined}
      source={initial ? <div className="problem">Check both people, copied from the last exit. Access is looked up fresh and needs a new approval.</div> : source && <div className="problem text-left [overflow-wrap:anywhere]">
        <p className="!mt-0 !text-[17px]"><strong>{providerNames[source.item.provider]}: {source.item.accountId}</strong> in {source.item.resource}, seen {formatTime(source.checked)}.</p>
        <p className="!mt-1 !text-[17px]">{source.item.evidence} Confirm who owns it, then fill in their details. Some scanned places may be outside what an exit covers.</p>
      </div>} />
  );
}
