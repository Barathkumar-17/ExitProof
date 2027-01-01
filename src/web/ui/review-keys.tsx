import type { Item } from "../items";
import { formatTime } from "../view";
import { AccessLine } from "./access-line";
import { Warnings } from "./review-warnings";
import { panel, rows, textLink } from "./styles";

type Props = {
  keys: Item[]; selected: string[]; leaver: string; busy: boolean;
  onChoose: (keyId: string, remove: boolean) => void;
  onReplace?: (item: Item) => void;
};

export function ReviewKeys({ keys, selected, leaver, busy, onChoose, onReplace }: Props) {
  return (
    <section aria-labelledby="keys">
      <h2 id="keys">{keys.length === 1 ? "Should this key be deleted?" : "Should these keys be deleted?"}</h2>
      <p className="mt-1 max-w-prose text-muted">
        A deploy key lets a computer copy your code, even after the person’s account is removed. If you are not sure, ask whoever looks after your code.
      </p>
      <ul className={`${panel} ${rows} mt-4`}>
        {keys.map((key) => {
          const remove = selected.includes(key.id);
          return (
            <li key={key.id} className="grid gap-x-5 gap-y-4 p-4 sm:grid-cols-[1fr_auto] sm:p-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <AccessLine state={remove ? "connected" : "kept"} />
                  <h3 id={`name-${key.id}`} className="min-w-0 break-words">{key.label}</h3>
                </div>
                <p className="mt-2 text-sm text-muted">
                  {key.ownership === "unknown" ? "Nobody knows who added it." : `Added by ${leaver}.`} Last used: {key.lastUsedAt ? formatTime(key.lastUsedAt) : "no record"}
                </p>
                <Warnings item={key} />
              </div>
              <div className="self-start sm:w-56">
                <div role="radiogroup" aria-labelledby={`name-${key.id}`} aria-describedby={`effect-${key.id}`} className="grid grid-cols-2 rounded-lg border border-muted/50 p-1">
                  <Choice name={key.id} text="Keep" checked={!remove} busy={busy} onChoose={() => onChoose(key.id, false)} />
                  <Choice name={key.id} text="Delete" checked={remove} busy={busy} onChoose={() => onChoose(key.id, true)} />
                </div>
                {onReplace && <button type="button" disabled={busy} aria-label={`Replace ${key.label}`}
                  className={`${textLink} min-h-11 w-full disabled:opacity-60`} onClick={() => onReplace(key)}>Replace</button>}
              </div>
              <p id={`effect-${key.id}`} className="text-sm sm:col-span-2">
                {remove
                  ? "You chose delete. Anything still using this key will lose access to your code."
                  : "You are keeping this key, so it keeps working. It will still be checked and shown in the report."}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Choice({ name, text, checked, busy, onChoose }: { name: string; text: string; checked: boolean; busy: boolean; onChoose: () => void }) {
  return (
    <label className="flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-muted has-[:checked]:bg-info-soft has-[:checked]:font-semibold has-[:checked]:text-ink">
      <input type="radio" name={`choice-${name}`} className="size-4 shrink-0 accent-action" checked={checked} aria-disabled={busy} onChange={onChoose} />
      {text}
    </label>
  );
}
