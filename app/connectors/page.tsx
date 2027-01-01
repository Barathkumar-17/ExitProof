import { pageAdmin } from "../../src/web/page-guard";
import { AccessDenied } from "../../src/web/ui/access-denied";
import { ConnectorsUnavailable } from "../../src/web/ui/connectors";

export const metadata = { title: "Connect a service" };

export default async function ConnectorsPage() {
  const admin = await pageAdmin();
  // Render Connectors here once the connector API is wired in.
  return "denied" in admin ? <AccessDenied reason={admin.denied} /> : <ConnectorsUnavailable />;
}
