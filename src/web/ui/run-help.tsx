import type { Provider } from "../../core/contracts";
import type { Step } from "../items";
import { providerNames } from "../labels";
import { reasonText } from "../view";
import { primaryButton, secondaryButton } from "./styles";

type Props = { provider: Provider; steps: Step[]; main: boolean; busy: boolean; onContinue: () => void };

/** Why one service stopped, and the one thing to do about it. */
export function RunHelp({ provider, steps, main, busy, onContinue }: Props) {
  const reasons = [...new Set(steps.map((s) => reasonText(s.reason, provider) ?? "The reason was not recorded. Check the item, then continue."))];
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-3xl bg-unknown-soft p-5">
      <div className="min-w-0 flex-1 basis-72 text-unknown">{reasons.map((reason) => <p key={reason}>{reason}</p>)}</div>
      <button type="button" className={main ? primaryButton : secondaryButton} aria-disabled={busy} onClick={onContinue}>Continue with {providerNames[provider]}</button>
    </div>
  );
}
