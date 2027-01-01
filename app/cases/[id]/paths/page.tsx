import Link from "next/link";
import { notFound } from "next/navigation";
import { AppError } from "../../../../src/core/api";
import { getCaseService } from "../../../../src/services";
import { casePaths } from "../../../../src/services/paths";
import { pageAdmin } from "../../../../src/web/page-guard";
import { AccessDenied } from "../../../../src/web/ui/access-denied";
import { PathExplorer } from "../../../../src/web/ui/path-explorer";
import { textLink } from "../../../../src/web/ui/styles";

export const metadata = { title: "Access paths" };

export default async function CasePaths({ params }: { params: Promise<{ id: string }> }) {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const { id } = await params;
  const view = await getCaseService().get(id).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  return (
    <PathExplorer report={casePaths(view)}>
      <p className="mt-3 text-lg">This is what was found at the start, not what is open now.</p>
      <Link className={`${textLink} inline-flex min-h-11 items-center`} href={`/cases/${encodeURIComponent(view.id)}`}>Back to {view.leaver.name}’s exit</Link>
    </PathExplorer>
  );
}
