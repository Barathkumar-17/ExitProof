import { pageAdmin } from "../../src/web/page-guard";
import { AccessDenied } from "../../src/web/ui/access-denied";
import { ScanScreen } from "../../src/web/ui/scan-screen";

export const metadata = { title: "Ghost scan" };

export default async function ScansPage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  return <ScanScreen />;
}
