import { pageAdmin } from "../../../src/web/page-guard";
import { AccessDenied } from "../../../src/web/ui/access-denied";
import { NewCaseForm } from "../../../src/web/ui/new-case-form";

export default async function NewCasePage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  return (
    <>
      <h1>New case</h1>
      <p className="mt-1 max-w-prose text-muted">Enter who is leaving and who takes over. ExitProof then reads their access. Nothing changes until you approve a plan.</p>
      <NewCaseForm simulated={process.env.PROVIDER_MODE !== "live"} />
    </>
  );
}
