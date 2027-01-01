import { pageAdmin } from "../../src/web/page-guard";
import { AccessDenied } from "../../src/web/ui/access-denied";
import { Monitoring } from "../../src/web/ui/monitoring";

export const metadata = { title: "Access monitoring" };

export default async function MonitoringPage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  return (
    <>
      <h1>Access monitoring</h1>
      <p className="mt-2 mb-6 max-w-prose text-muted">Recheck closed items after a case finishes. Checks only read access. Nothing is removed automatically.</p>
      <Monitoring />
    </>
  );
}
