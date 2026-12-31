import { pageAdmin } from "../../../src/web/page-guard";
import { AccessDenied } from "../../../src/web/ui/access-denied";
import { NewCaseForm } from "../../../src/web/ui/new-case-form";

export const metadata = { title: "Offboard someone" };

export default async function NewCasePage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  return (
    <>
      <h1>Offboard someone</h1>
      <p className="mt-1 max-w-prose text-muted">Tell us who is leaving and who takes over their work. We look up their access. Nothing changes until you approve it.</p>
      <NewCaseForm simulated={process.env.PROVIDER_MODE !== "live"} />
    </>
  );
}
