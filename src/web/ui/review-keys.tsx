import type { Item } from "../items";
import type { Choices } from "../scene";
import { formatTime } from "../view";
import { Warnings } from "./review-warnings";
import { rows, textLink } from "./styles";

type Props = {
  keys: Item[]; choices: Choices; leaver: string; busy: boolean;
  onChoose: (keyId: string, remove: boolean) => void;
  onReplace?: (item: Item) => void;
};

export function ReviewKeys({ keys, choices, leaver, busy, onChoose, onReplace }: Props) {
  return (
    <section aria-labelledby="keys">
      <h2 id="keys">{keys.length === 1 ? "Keep or cut this key?" : "Keep or cut these keys?"}</h2>
      <p className="mt-1">A deploy key lets a computer copy your code, even after the account is gone.</p>
      <ul className={`${rows} mt-2`}>
        {keys.map((key) => {
          const remove = choices[key.id];
          return (
            <li key={key.id} className="grid gap-x-8 gap-y-3 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0">
                <h3 id={`name-${key.id}`} className="break-words">{key.label}</h3>
                <p className="text-muted">{key.ownership === "unknown" ? "Nobody knows who added it." : `Added by ${leaver}.`} Last used: {key.lastUsedAt ? formatTime(key.lastUsedAt) : "no record"}</p>
                <Warnings item={key} />
                <p id={`effect-${key.id}`} className="mt-1">
                  {remove === undefined ? "Not chosen yet." : remove ? "Cut: anything still using this key loses access to your code." : "Keep: this key goes on working. It is still checked at the end."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                <div role="radiogroup" aria-labelledby={`name-${key.id}`} aria-describedby={`effect-${key.id}`} className="flex rounded-full bg-ground p-1">
                  <Choice name={key.id} text="Keep" checked={remove === false} busy={busy} onChoose={() => onChoose(key.id, false)} />
                  <Choice name={key.id} text="Cut" checked={remove === true} busy={busy} onChoose={() => onChoose(key.id, true)} />
                </div>
                {onReplace && <button type="button" disabled={busy} aria-label={`Swap key: ${key.label}`} className={`${textLink} min-h-11 disabled:opacity-60`} onClick={() => onReplace(key)}>Swap key</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Choice({ name, text, checked, busy, onChoose }: { name: string; text: string; checked: boolean; busy: boolean; onChoose: () => void }) {
  return (
    <label className="relative flex min-h-11 min-w-16 items-center justify-center rounded-full px-4 font-bold has-[:checked]:bg-ink has-[:checked]:text-white has-[:focus-visible]:outline-4 has-[:focus-visible]:outline-[#2f4fe0]">
      <input type="radio" name={`choice-${name}`} className="absolute inset-0 opacity-0" checked={checked} aria-disabled={busy} onChange={onChoose} />
      {text}
    </label>
  );
}
