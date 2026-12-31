import Link from "next/link";
import { getCaseService } from "../src/services";
import { pageAdmin } from "../src/web/page-guard";
import { AccessDenied } from "../src/web/ui/access-denied";
import { CasesList } from "../src/web/ui/cases-list";
import { primaryButton } from "../src/web/ui/styles";

export const metadata = { title: "Offboardings" };

export default async function CasesPage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const cases = await getCaseService().list();
  return (
    <>
      <h1>Someone leaving? Remove their access and prove it.</h1>
      <p className="mt-2 max-w-prose text-muted">Removing an account is not always enough: a key they created can keep working. ExitProof finds every way in, removes what you approve, then reads each service again.</p>
      {cases.length === 0 && <ol className="mt-4 grid gap-3 sm:grid-cols-3">
        {[["Review", "See what they can reach and what work they own."], ["Approve", "Nothing changes until you say so."], ["Get proof", "Each item is checked again and marked."]].map(([title, text], index) => (
          <li key={title} className="border-t-4 border-line pt-2"><p className="font-semibold">{index + 1}. {title}</p><p className="text-sm text-muted">{text}</p></li>
        ))}
      </ol>}
      <Link href="/cases/new" className={`${primaryButton} mt-6`}>Offboard someone</Link>
      <h2 className="mt-10">Offboardings</h2>
      <CasesList cases={cases} />
    </>
  );
}
