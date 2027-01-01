import { byService, isWork, meaning, type Item } from "../items";
import { providerNames } from "../labels";
import { Warnings } from "./review-warnings";
import { ServiceMark } from "./service-mark";
import { rows } from "./styles";

/** Everything except the deploy keys, which have their own question. */
export function ReviewFound({ items, successor, blocked }: { items: Item[]; successor: string; blocked: boolean }) {
  const rest = items.filter((i) => i.kind !== "deploy_key");
  if (items.length === 0) return (
    <section aria-labelledby="found">
      <h2 id="found">Nothing found</h2>
      <p className="mt-1">No access or open work was found.{blocked && " That does not prove there is none, because the problem on this page is not fixed yet."}</p>
    </section>
  );
  return <>
    <Group id="access" title="Access that will be removed" items={rest.filter((i) => !isWork(i))} />
    <Group id="work" title={`Work that moves to ${successor}`} items={rest.filter(isWork)} />
  </>;
}

function Group({ id, title, items }: { id: string; title: string; items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul className={`${rows} mt-1`}>
        {byService(items).flatMap((service) => service.items.map((item) => (
          <li key={item.id} className="grid gap-x-8 py-3 sm:grid-cols-2">
            <span className="flex min-w-0 items-center gap-3 self-start"><ServiceMark provider={service.provider} /><span className="sr-only">{providerNames[service.provider]}: </span><strong className="min-w-0 break-words">{item.label}</strong></span>
            <span className="max-sm:pl-8">{meaning[item.actionId]}{item.actionId === "CL1" && " They will be banned and signed out."}<Warnings item={item} /></span>
          </li>
        )))}
      </ul>
    </section>
  );
}
