import Link from "next/link";
import { getCaseService } from "../src/services";
import { caseStatusStyles } from "../src/web/labels";
import { pageAdmin } from "../src/web/page-guard";
import { AccessDenied } from "../src/web/ui/access-denied";
import { byUrgency } from "../src/web/ui/cases-list";
import { NewCaseForm } from "../src/web/ui/new-case-form";

export const metadata = { title: "Who’s leaving?" };

export default async function HomePage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const cases = byUrgency(await getCaseService().list());
  const waiting = cases.filter((c) => c.status !== "complete").slice(0, 1);
  return (
    <NewCaseForm simulated={process.env.PROVIDER_MODE !== "live"} note={<>
      {waiting.map((c) => <Link key={c.id} href={`/cases/${encodeURIComponent(c.id)}`}>{c.leaverName}: {caseStatusStyles[c.status].label.toLowerCase()}</Link>)}
      {cases.length > 0 && <Link href="/cases">All exits ({cases.length})</Link>}
      <Link href="/scans">Scan for ghost access</Link>
    </>} />
  );
}
