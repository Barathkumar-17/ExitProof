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
import { ServiceMark } from "../../../src/web/ui/service-mark";
import { sidePanel, withSide } from "../../../src/web/ui/styles";

export const metadata = { title: "Offboard someone" };

const services = [["github", "GitHub"], ["clerk", "Clerk"], ["asana", "Asana"]] as const;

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
    <>
      <h1>Offboard someone</h1>
      {initial && <p className="mt-3 rounded-lg bg-info-soft p-4">Check both people copied from the previous case. This case starts with fresh discovery and requires a new approval.</p>}
      <p className="mt-2 max-w-prose text-muted">Tell us who is leaving and who takes over their work.</p>
      {source && <section className="mt-6 rounded-lg bg-info-soft p-4 [overflow-wrap:anywhere]">
        <h2>{providerNames[source.item.provider]} · {source.item.accountId}</h2>
        <p>{source.item.resource} · {formatTime(source.checked)}</p>
        <p className="mt-2">{source.item.evidence}</p>
        <p className="mt-2">Confirm who owns this account and enter their details below. Discovery checks the configured offboarding scope again. Some scanned resources may fall outside that scope.</p>
      </section>}
      <div className={`${withSide} mt-8`}>
        <NewCaseForm key={String(query.from ?? query.finding ?? "new")} initial={initial} simulated={process.env.PROVIDER_MODE !== "live"}
          githubUsername={source?.item.provider === "github" ? source.item.accountId ?? undefined : undefined} />
        <aside aria-labelledby="next-heading" className={sidePanel}>
          <h2 id="next-heading">What happens next</h2>
          <ol className="mt-4 list-decimal space-y-4 pl-5 marker:font-semibold marker:text-muted">
            <li className="pl-1">
              ExitProof looks up their access in three services.
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted">
                {services.map(([provider, name]) => (
                  <li key={provider} className="inline-flex items-center gap-1.5"><ServiceMark provider={provider} className="size-4" />{name}</li>
                ))}
              </ul>
            </li>
            <li className="pl-1">You check what it found and review a removal plan.</li>
            <li className="pl-1">You approve the plan. Until then ExitProof only reads, and nothing changes.</li>
          </ol>
        </aside>
      </div>
    </>
  );
}
