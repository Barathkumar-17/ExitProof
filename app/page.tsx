import Link from "next/link";
import { getCaseService } from "../src/services";
import { pageAdmin } from "../src/web/page-guard";
import { AccessDenied } from "../src/web/ui/access-denied";
import { CasesList } from "../src/web/ui/cases-list";
import { primaryButton } from "../src/web/ui/styles";

export default async function CasesPage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const cases = await getCaseService().list();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>Cases</h1>
        <Link href="/cases/new" className={primaryButton}>New case</Link>
      </div>
      <p className="mt-1 text-muted">One case removes one person&apos;s access and checks that it is gone.</p>
      <CasesList cases={cases} />
    </>
  );
}
