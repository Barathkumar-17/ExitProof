import { pageAdmin } from "../../src/web/page-guard";
import { AccessDenied } from "../../src/web/ui/access-denied";
import { Monitoring } from "../../src/web/ui/monitoring";

export const metadata = { title: "Watch" };

export default async function MonitoringPage() {
  const admin = await pageAdmin();
  return "denied" in admin ? <AccessDenied reason={admin.denied} /> : <Monitoring />;
}
