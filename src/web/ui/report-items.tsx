import { resultLine, type Item } from "../items";
import { actionLabels, providerNames, verdictStyles } from "../labels";
import { checkReasonText, formatTime } from "../view";
import { AccessLine } from "./access-line";
import { advice, privacyNote } from "./report-advice";
import { ServiceMark } from "./service-mark";
import { StatusBadge } from "./status-badge";
import { panel, rows } from "./styles";

const badge = (item: Item) => <StatusBadge status={verdictStyles[item.result?.verdict ?? "unknown"]} />;

function Service({ item, kept = false }: { item: Item; kept?: boolean }) {
  return (
    <p className="flex items-center gap-1.5 text-sm text-muted">
      <ServiceMark provider={item.provider} className="size-4" />
      {providerNames[item.provider]}: {kept ? "Deploy key you kept" : actionLabels[item.actionId]}
    </p>
  );
}

function Evidence({ item }: { item: Item }) {
  if (!item.result) return <p className="text-sm text-muted">Not checked yet. Evidence: none</p>;
  return (
    <p className="text-sm text-muted">
      <span className="block break-words">Evidence: {item.result.evidence || "none"}</span>
      <span className="block">Checked {formatTime(item.result.checkedAt)}</span>
    </p>
  );
}

/** Items not proven closed: why, and what to do. */
export function GapList({ items, keptKeyIds }: { items: Item[]; keptKeyIds: string[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="attention">
      <h2 id="attention" className="break-after-avoid">Needs your attention</h2>
      {items.some((i) => i.result?.verdict !== "still_open") && (
        <p className="mt-1 max-w-prose">“Unknown” means ExitProof could not prove it either way. Treat it as still open until a check proves it closed.</p>
      )}
      <ul className={`${panel} ${rows} mt-4`}>
        {items.map((item) => {
          const kept = keptKeyIds.includes(item.id);
          const privacy = privacyNote(item);
          return (
            <li key={item.id} className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3 p-6 sm:grid-cols-[auto_1fr_auto] sm:items-start break-inside-avoid">
              <AccessLine state={resultLine(item)} className="sm:mt-1" />
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <h3 className="text-lg break-words">{item.label}</h3>
                <Service item={item} kept={kept} />
                <dl className="mt-4 grid gap-4 md:grid-cols-2 md:gap-8">
                  <div>
                    <dt className="font-semibold">Why</dt>
                    <dd>{item.result ? checkReasonText(item.result.reason) : "It has not been checked yet."}{privacy && <span className="mt-1 block">{privacy}</span>}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">What to do</dt>
                    <dd>{kept ? "You chose to keep this key, so it was not deleted. If nobody needs it, delete it in GitHub under the repository’s Settings, Deploy keys, then check again." : advice(item)}</dd>
                  </div>
                </dl>
                <div className="mt-4"><Evidence item={item} /></div>
              </div>
              <div className="col-start-2 row-start-1 justify-self-end sm:col-start-3">{badge(item)}</div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Items the verifier proved closed. */
export function ClosedList({ id, title, items, keptKeyIds }: { id: string; title: string; items: Item[]; keptKeyIds: string[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="break-after-avoid">{title}</h2>
      <ul className={`${panel} ${rows} mt-3`}>
        {items.map((item) => (
          <li key={item.id} className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2 px-6 py-4 sm:grid-cols-[auto_1fr_1fr_auto] sm:items-start break-inside-avoid">
            <AccessLine state={resultLine(item)} className="sm:mt-0.5" />
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <h3 className="break-words">{item.label}</h3>
              <Service item={item} kept={keptKeyIds.includes(item.id)} />
            </div>
            <div className="col-span-2 min-w-0 sm:col-span-1">
              {item.result && <p className="text-sm">{checkReasonText(item.result.reason)}</p>}
              <Evidence item={item} />
            </div>
            <div className="col-start-2 row-start-1 justify-self-end sm:col-start-4">{badge(item)}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
