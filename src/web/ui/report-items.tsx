import { Time } from "./local-time";
import type { ReactNode } from "react";
import type { Choice } from "../../core/prediction";
import { resultLine, type Item } from "../items";
import { actionLabels, providerNames, verdictStyles } from "../labels";
import { checkReasonText } from "../view";
import { AccessLine } from "./access-line";
import { advice, privacyNote } from "./report-advice";
import { ServiceMark } from "./service-mark";
import { rows } from "./styles";

type Prediction = Choice["outcomes"][number]["prediction"];
/** What the approved plan expected, by item id. Absent when there is no current simulation. */
export type Predictions = Map<string, Prediction>;
type ListProps = { items: Item[]; keptKeyIds: string[]; predictions?: Predictions };

const verdictColour = { closed: "text-closed", still_open: "text-open", unknown: "text-unknown" };
const predicted: Record<Prediction, string> = { closed: "closed", remaining: "stays open", transferred: "handed over", unknown: "can’t say" };

/** Only a definite prediction and a definite read can disagree. */
function differs(prediction: Prediction | undefined, item: Item): boolean {
  const verdict = item.result?.verdict ?? "unknown";
  return prediction !== undefined && prediction !== "unknown" && verdict !== "unknown" && (prediction === "remaining") !== (verdict === "still_open");
}

/** One line of the ledger: the item, what was read and when, then the verdict beside what was expected. */
function Entry({ item, kept, predictions, children }: { item: Item; kept: boolean; predictions?: Predictions; children?: ReactNode }) {
  const verdict = item.result?.verdict ?? "unknown", prediction = predictions?.get(item.id);
  return (
    <li className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 py-4 break-inside-avoid sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.25fr)_11rem] print:sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.25fr)_9rem] print:gap-x-4 print:py-2">
      <AccessLine state={resultLine(item)} className="mt-0.5" />
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <h3 className="break-words print:text-sm">{item.label}</h3>
        <p className="flex items-start gap-1.5 text-[.94em] text-muted"><ServiceMark provider={item.provider} className="mt-1 size-4 shrink-0 print:mt-0" />{providerNames[item.provider]}: {kept ? "Deploy key you kept" : actionLabels[item.actionId]}</p>
      </div>
      <div className="col-span-2 min-w-0 space-y-1 [overflow-wrap:anywhere] sm:col-span-1">
        {item.result ? <>
          {(verdict !== "closed" || !item.result.evidence) && <p>{checkReasonText(item.result.reason)}</p>}
          {item.result.evidence ? <p>{item.result.evidence}</p> : <p>No evidence was saved.</p>}
          <p className="text-[.94em] text-muted">Checked <Time iso={item.result.checkedAt} /></p>
        </> : <p>Not checked yet.</p>}
        {children}
      </div>
      <div className="col-start-2 row-start-1 justify-self-end text-right sm:col-start-4">
        <p className={`font-bold ${verdictColour[verdict]}`}>{verdictStyles[verdict].label}</p>
        {predictions && <p className={`text-[.94em] ${differs(prediction, item) ? "font-bold text-unknown" : "text-muted"}`}>
          {prediction ? `Predicted: ${predicted[prediction]}` : "Not predicted"}{differs(prediction, item) && <span className="block">Differs from the prediction</span>}
        </p>}
      </div>
    </li>
  );
}

/** Items not proven closed: why, and what to do. */
export function GapList({ items, keptKeyIds, predictions }: ListProps) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="attention">
      <h2 id="attention" className="break-after-avoid">Not proven closed</h2>
      {items.some((i) => i.result?.verdict !== "still_open") && <p className="mt-1 max-w-prose">“Unknown” means ExitProof could not prove it either way. Treat it as still open.</p>}
      <ul className={`${rows} mt-1`}>
        {items.map((item) => {
          const kept = keptKeyIds.includes(item.id), privacy = privacyNote(item);
          return (
            <Entry key={item.id} item={item} kept={kept} predictions={predictions}>
              {privacy && <p>{privacy}</p>}
              <p className="font-bold">{kept ? "You chose to keep this key, so it was not deleted. If nobody needs it, delete it in GitHub under the repository’s Settings, Deploy keys, then check again." : advice(item)}</p>
            </Entry>
          );
        })}
      </ul>
    </section>
  );
}

/** Items the verifier proved closed. */
export function ClosedList({ title, items, keptKeyIds, predictions }: ListProps & { title: string }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="closed">
      <h2 id="closed" className="break-after-avoid">{title}</h2>
      <ul className={`${rows} mt-1`}>{items.map((item) => <Entry key={item.id} item={item} kept={keptKeyIds.includes(item.id)} predictions={predictions} />)}</ul>
    </section>
  );
}
