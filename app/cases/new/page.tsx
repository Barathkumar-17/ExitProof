import { pageAdmin } from "../../../src/web/page-guard";
import { AccessDenied } from "../../../src/web/ui/access-denied";
import { NewCaseForm } from "../../../src/web/ui/new-case-form";
import { ServiceMark } from "../../../src/web/ui/service-mark";
import { sidePanel, withSide } from "../../../src/web/ui/styles";

export const metadata = { title: "Offboard someone" };

const services = [["github", "GitHub"], ["clerk", "Clerk"], ["asana", "Asana"]] as const;

export default async function NewCasePage() {
  const admin = await pageAdmin();
  if ("denied" in admin) return <AccessDenied reason={admin.denied} />;
  return (
    <>
      <h1>Offboard someone</h1>
      <p className="mt-2 max-w-prose text-muted">Tell us who is leaving and who takes over their work.</p>
      <div className={`${withSide} mt-8`}>
        <NewCaseForm simulated={process.env.PROVIDER_MODE !== "live"} />
        <aside aria-labelledby="next-heading" className={sidePanel}>
          <h2 id="next-heading">What happens next</h2>
          <ol className="mt-4 list-decimal space-y-4 pl-5 marker:font-semibold marker:text-muted">
            <li className="pl-1">
              ExitProof looks up their access in three services.
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted">
                {services.map(([provider, name]) => (
                  <li key={provider} className="inline-flex items-center gap-1.5"><ServiceMark provider={provider} className="size-4" />{name}</li>
                ))}
              </ul>
            </li>
            <li className="pl-1">You check what it found and review a removal plan.</li>
            <li className="pl-1">You approve the plan. Until then ExitProof only reads, and nothing changes.</li>
          </ol>
        </aside>
      </div>
    </>
  );
}
