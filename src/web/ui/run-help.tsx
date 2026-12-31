import type { Provider } from "../../core/contracts";
import { byService, type Step } from "../items";
import { providerNames } from "../labels";
import { reasonText } from "../view";
import { ServiceMark } from "./service-mark";
import { primaryButton, secondaryButton } from "./styles";

type Props = { steps: Step[]; busy: boolean; onContinue: (provider: Provider) => void };

/** What is stuck, why, and the one thing to do about it. */
export function RunHelp({ steps, busy, onContinue }: Props) {
  const stuck = byService(steps.filter((s) => s.state === "paused"));
  if (stuck.length === 0) return null;
  return (
    <section aria-labelledby="help" className="rounded-xl border border-unknown/40 bg-unknown-soft p-5 sm:p-6">
      <h2 id="help">Your help is needed</h2>
      <div className="divide-y divide-unknown/30">
        {stuck.map(({ provider, items }, index) => (
          <div key={provider} className="grid gap-4 py-4 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-8">
            <div className="max-w-prose">
              <p className="flex items-center gap-2 font-semibold"><ServiceMark provider={provider} />{providerNames[provider]} is stuck</p>
              <ul className="mt-1 space-y-2">
                {items.map((step) => (
                  <li key={step.id}>
                    <span className="block font-medium break-words">{step.label}</span>
                    {reasonText(step.reason, step.provider) ?? "The reason was not recorded. Check the item, then continue."}
                  </li>
                ))}
              </ul>
            </div>
            <button type="button" className={index === 0 ? primaryButton : secondaryButton} aria-disabled={busy} onClick={() => onContinue(provider)}>
              Continue with {providerNames[provider]}
            </button>
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm">If you cannot fix it, you can skip the paused step in the list below.</p>
    </section>
  );
}
