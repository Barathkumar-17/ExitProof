import { byService, isWork, meaning, type Item } from "../items";
import { providerNames } from "../labels";
import { AccessLine } from "./access-line";
import { Warnings } from "./review-warnings";
import { ServiceMark } from "./service-mark";
import { panel, rows } from "./styles";

/** What will happen to one item, in words. */
function outcome(item: Item, successor: string): string {
  if (isWork(item)) return `Moves to ${successor}`;
  return item.actionId === "CL1" ? "Will be banned and signed out" : "Will be removed";
}

/** Everything except the deploy keys, which have their own question. */
export function ReviewFound({ items, successor, blocked }: { items: Item[]; successor: string; blocked: boolean }) {
  const rest = items.filter((i) => i.kind !== "deploy_key");
  const access = rest.filter((i) => !isWork(i));
  const work = rest.filter(isWork);
  return (
    <section aria-labelledby="found">
      <h2 id="found">What ExitProof found</h2>
      {items.length === 0 && (
        <p className="mt-1 max-w-prose text-muted">
          No access or open work was found.{blocked && " That does not prove there is none, because the problem on this page is not fixed yet."}
        </p>
      )}
      {rest.length > 0 && (
        <>
          <p className="mt-1 max-w-prose text-muted">Everything here was connected when ExitProof looked. Nothing changes until you approve.</p>
          <div className={`${panel} ${rows} mt-4`}>
            <Group title="Access that will be removed" items={access} successor={successor} />
            <Group title={`Work that moves to ${successor}`} items={work} successor={successor} />
          </div>
        </>
      )}
    </section>
  );
}

function Group({ title, items, successor }: { title: string; items: Item[]; successor: string }) {
  if (items.length === 0) return null;
  return (
    <div className="p-4 sm:p-5">
      <h3>{title}</h3>
      <ul className={`${rows} mt-1`}>
        {byService(items).map((service) => (
          <li key={service.provider} className="grid gap-x-4 gap-y-1 pt-4 pb-1 sm:grid-cols-[6rem_1fr]">
            <span className="flex items-center gap-2 self-start text-sm font-medium"><ServiceMark provider={service.provider} />{providerNames[service.provider]}</span>
            <ul className="min-w-0">
              {service.items.map((item) => (
                <li key={item.id} className="grid grid-cols-[4.5rem_1fr] gap-x-4 gap-y-1 pb-3 sm:grid-cols-[4.5rem_1fr_9rem]">
                  <AccessLine state="connected" />
                  <span className="min-w-0">
                    <span className="block break-words font-medium">{item.label}</span>
                    <span className="block text-sm text-muted">{meaning[item.actionId]}</span>
                    <Warnings item={item} />
                  </span>
                  <span className="col-start-2 text-sm font-medium sm:col-start-3 sm:pt-0.5 sm:text-right">{outcome(item, successor)}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
