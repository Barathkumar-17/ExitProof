import Link from "next/link";
import { getCaseService } from "../../src/services";
import { pageAdmin } from "../../src/web/page-guard";
import { AccessDenied } from "../../src/web/ui/access-denied";
import { CasesList } from "../../src/web/ui/cases-list";
import { StatePage } from "../../src/web/ui/scene/state-page";
import { primaryButton } from "../../src/web/ui/styles";

export const metadata = { title: "Exits" };

export default async function CasesPage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const cases = await getCaseService().list();
  if (!cases.length) return <StatePage headline="Nobody is leaving" text="Start an exit when someone does."><Link href="/" className="pill">New exit</Link></StatePage>;
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-10 flex flex-col items-center gap-5">
        <h1>Exits</h1>
        <Link href="/" className={primaryButton}>New exit</Link>
      </div>
      <CasesList cases={cases} />
    </div>
  );
}
