import Link from "next/link";
import { getCaseService } from "../../../../src/services";
import { casePaths } from "../../../../src/services/paths";
import { pageAdmin } from "../../../../src/web/page-guard";
import { AccessDenied } from "../../../../src/web/ui/access-denied";
import { PathExplorer } from "../../../../src/web/ui/path-explorer";
import { textLink } from "../../../../src/web/ui/styles";

export default async function CasePaths({ params }: { params: Promise<{ id: string }> }) {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const view = await getCaseService().get((await params).id);
  return <>
    <Link className={textLink} href={`/cases/${encodeURIComponent(view.id)}`}>Back to case</Link>
    <h1 className="mt-3">Access at discovery</h1>
    <p className="mt-2 text-muted">These are potential paths before the plan runs. See the case report for verified results.</p>
    <PathExplorer report={casePaths(view)} />
  </>;
}
