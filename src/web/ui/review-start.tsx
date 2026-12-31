// Before there is anything to review: the invitation to look, and the wait while it happens.
import { providers, type Provider } from "../../core/contracts";
import { providerNames } from "../labels";
import { ServiceMark } from "./service-mark";
import { panel, primaryButton, rows } from "./styles";

const looksFor: Record<Provider, string> = {
  github: "Organization membership, deploy keys, open issues and pull requests",
  clerk: "The account they use to sign in to your app",
  asana: "Membership of one private project, and open tasks",
};

export function StartReview({ name, busy, onStart }: { name: string; busy: boolean; onStart: () => void }) {
  return (
    <section aria-labelledby="start" className={`${panel} max-w-3xl p-5 sm:p-8`}>
      <h2 id="start">Find out what {name} can still reach</h2>
      <p className="mt-1 text-muted">ExitProof looks in these three services. It only reads, so nothing is changed.</p>
      <ServiceRows />
      <button type="button" className={`${primaryButton} mt-6 w-full sm:w-auto`} aria-disabled={busy} onClick={onStart}>Read access</button>
    </section>
  );
}

export function LookingUp() {
  return (
    <div role="status" className={`${panel} max-w-3xl p-5 sm:p-8`}>
      <p className="text-xl font-semibold">Looking through GitHub, Clerk and Asana</p>
      <p className="mt-1 text-muted">This takes a few seconds. Nothing is being changed, and this page updates by itself.</p>
      <ServiceRows looking />
    </div>
  );
}

function ServiceRows({ looking = false }: { looking?: boolean }) {
  return (
    <ul className={`${rows} mt-5 border-y border-line`}>
      {providers.map((provider) => (
        <li key={provider} className="flex items-center gap-4 py-4">
          <ServiceMark provider={provider} className="size-6" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{providerNames[provider]}</span>
            <span className="block text-sm text-muted">{looksFor[provider]}</span>
          </span>
          {looking && (
            <svg aria-hidden="true" viewBox="0 0 64 8" className="hidden h-2 w-16 shrink-0 text-muted sm:block" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M2 4h60" strokeDasharray="1 7" className="animate-travel" />
            </svg>
          )}
        </li>
      ))}
    </ul>
  );
}
