import Link from "next/link";
import { getCaseService } from "../src/services";
import { pageAdmin } from "../src/web/page-guard";
import { AccessDenied } from "../src/web/ui/access-denied";
import { CasesList } from "../src/web/ui/cases-list";
import { HowItWorks, KeyExample } from "../src/web/ui/how-it-works";
import { primaryButton, secondaryButton } from "../src/web/ui/styles";

export const metadata = { title: "Offboardings" };

export default async function CasesPage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const cases = await getCaseService().list();
  return (
    <>
      <div className="grid gap-8 lg:grid-cols-2 lg:items-center lg:gap-12">
        <div>
          <h1>Someone leaving? Remove their access and prove it.</h1>
          <p className="mt-4 max-w-prose text-muted">Removing an account is not always enough. ExitProof finds the keys, accounts and work they still hold, removes what you approve, then checks again.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/cases/new" className={primaryButton}>Offboard someone</Link>
            <Link href="/scans" className={secondaryButton}>Scan for ghost access</Link>
            <Link href="/monitoring" className={secondaryButton}>Monitor access</Link>
          </div>
        </div>
        <KeyExample />
      </div>
      <HowItWorks compact={cases.length > 0} />
      <h2 className={cases.length > 0 ? "mt-8" : "mt-12"}>Offboardings</h2>
      <CasesList cases={cases} />
    </>
  );
}
