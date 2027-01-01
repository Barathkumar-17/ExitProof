import Link from "next/link";
import { notFound } from "next/navigation";
import { AppError } from "../../../../src/core/api";
import { scanPaths } from "../../../../src/services/paths";
import { pageAdmin } from "../../../../src/web/page-guard";
import { AccessDenied } from "../../../../src/web/ui/access-denied";
import { PathExplorer } from "../../../../src/web/ui/path-explorer";
import { textLink } from "../../../../src/web/ui/styles";

export const metadata = { title: "Access paths" };

export default async function PathsPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const { id } = await params;
  const report = await scanPaths(id).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  return (
    <PathExplorer report={report} account="an account">
      <p className="mt-3 text-lg">This is what the scan saw. It may have changed since.</p>
      <Link className={`${textLink} inline-flex min-h-11 items-center`} href="/scans">Back to the scan</Link>
    </PathExplorer>
  );
}
