import { pageAdmin } from "../../src/web/page-guard";
import { AccessDenied } from "../../src/web/ui/access-denied";
import { ScanScreen } from "../../src/web/ui/scan-screen";

export const metadata = { title: "Ghost access scans" };

export default async function ScansPage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  return (
    <>
      <h1>Ghost access scans</h1>
      <p className="mt-2 max-w-prose text-muted">
        Find access held by people missing from your current roster. A scan reads the connected services and saves its findings.
        It never removes access or opens a case.
      </p>
      <ScanScreen />
    </>
  );
}
