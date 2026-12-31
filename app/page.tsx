import { getCaseService } from "../src/services";
import { pageAdmin } from "../src/web/page-guard";
import { AccessDenied } from "../src/web/ui/access-denied";

export default async function CasesPage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  const cases = await getCaseService().list();
  return (
    <>
      <h1>Cases</h1>
      <p className="mt-2 text-muted">{cases.length} sample cases ready.</p>
    </>
  );
}
