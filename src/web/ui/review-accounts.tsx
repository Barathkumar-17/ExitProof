import type { CaseView } from "../../core/api";
import type { Provider } from "../../core/contracts";
import { providerNames } from "../labels";
import { blockerText } from "../view";
import { ServiceMark } from "./service-mark";
import { panel, rows, secondaryButton } from "./styles";

type Identity = CaseView["identities"][number];

/** Blocks everything else, so it is asked first. */
export function ConfirmAccounts({ identities, blockers, busy, onConfirm }: { identities: Identity[]; blockers: string[]; busy: boolean; onConfirm: (id: string) => void }) {
  const one = identities.length === 1;
  return (
    <section aria-labelledby="confirm" className="rounded-xl border-2 border-action bg-surface p-5 sm:p-6">
      <h2 id="confirm">{one ? `Is this their ${providerNames[identities[0]!.provider]} account?` : "Are these their accounts?"}</h2>
      <p className="mt-1 text-muted">ExitProof is not sure about {one ? "this match" : "these matches"}. Confirm only if you recognise it.</p>
      <ul className={`${rows} mt-3`}>
        {identities.map((identity) => (
          <li key={identity.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
            <ServiceMark provider={identity.provider} className="size-6" />
            <span className="min-w-0 flex-1 basis-48">
              <span className="block break-words font-semibold">{identity.label}</span>
              <span className="block text-sm text-muted">{providerNames[identity.provider]} account for the {identity.role === "leaver" ? "person leaving" : "person taking over"}</span>
            </span>
            <button type="button" className={`${secondaryButton} w-full sm:w-auto`} aria-disabled={busy} onClick={() => onConfirm(identity.id)}>
              Confirm this account
            </button>
          </li>
        ))}
      </ul>
      {blockers.length > 0 && <div role="alert"><ul className="mt-2 text-sm text-unknown">{blockers.map((b) => <li key={b}>{blockerText(b)}</li>)}</ul></div>}
    </section>
  );
}

const certainty = (identity: Identity) => (identity.confidence === "exact" ? "exact match" : identity.confirmed ? "confirmed by you" : "not confirmed");

export function MatchedAccounts({ count, services }: { count: number; services: { provider: Provider; items: Identity[] }[] }) {
  return (
    <details className={`${panel} px-4 sm:px-5`}>
      <summary className="min-h-11 py-3 font-medium">Accounts we matched ({count})</summary>
      {count === 0 && <p className="pb-4 text-muted">No accounts were matched.</p>}
      <ul className={rows}>
        {services.map(({ provider, items }) => (
          <li key={provider} className="grid gap-x-4 gap-y-2 py-4 sm:grid-cols-[7rem_1fr_1fr]">
            <span className="flex items-center gap-2 self-start font-medium"><ServiceMark provider={provider} />{providerNames[provider]}</span>
            <Side title="Leaving" accounts={items.filter((i) => i.role === "leaver")} />
            <Side title="Taking over" accounts={items.filter((i) => i.role === "successor")} />
          </li>
        ))}
      </ul>
    </details>
  );
}

function Side({ title, accounts }: { title: string; accounts: Identity[] }) {
  return (
    <div className="min-w-0 text-sm">
      <p className="text-muted">{title}</p>
      {accounts.length === 0 && <p>No match</p>}
      {accounts.map((account) => (
        <p key={account.id} className="break-words">{account.label} <span className="text-muted">({certainty(account)})</span></p>
      ))}
    </div>
  );
}
