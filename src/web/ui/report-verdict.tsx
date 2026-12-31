import type { ReactNode } from "react";
import type { Verdict } from "../../core/api";
import type { Item } from "../items";
import { verdictStyles } from "../labels";
import { Segments } from "./run-segments";

const verdictOf = (item: Item): Verdict => item.result?.verdict ?? "unknown";
const fill: Record<Verdict, string> = { closed: "bg-closed", still_open: "bg-open", unknown: "bg-unknown" };
const legend: Verdict[] = ["still_open", "unknown", "closed"];

type Props = { leaverName: string; items: Item[]; children?: ReactNode };

/** The answer first: is everything proven closed? Green is used only when every item is. */
export function ReportVerdict({ leaverName, items, children }: Props) {
  const count = (verdict: Verdict) => items.filter((i) => verdictOf(i) === verdict).length;
  const gaps = items.length - count("closed");
  const allClosed = items.length > 0 && gaps === 0;
  return (
    <section aria-labelledby="verdict" className="overflow-hidden rounded-xl border border-line bg-surface">
      {allClosed ? (
        <div className="bg-closed px-6 py-10 text-white sm:px-10 sm:py-14 print:bg-white print:py-6 print:text-closed">
          <h2 id="verdict" className="max-w-2xl text-4xl leading-tight font-bold sm:text-5xl sm:leading-tight">Every item is proven closed.</h2>
          <CutLine />
          <p className="max-w-prose text-lg">
            {`ExitProof read ${items.length === 1 ? "the item" : `all ${items.length} items`} on ${leaverName}’s list again after the changes. ${items.length === 1 ? "It" : "Every one"} came back closed.`}
          </p>
        </div>
      ) : (
        <div className="px-6 pt-8 sm:px-10 sm:pt-10">
          <h2 id="verdict" className="max-w-2xl text-3xl leading-tight font-bold sm:text-4xl sm:leading-tight">
            {items.length === 0 ? "No items were checked." : `${gaps} of ${items.length} ${items.length === 1 ? "item" : "items"} ${gaps === 1 ? "is" : "are"} not proven closed.`}
          </h2>
          <p className="mt-2 max-w-prose text-lg">
            {items.length === 0 ? "There is nothing here to prove." : "Deal with what needs your attention below, then check again."}
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-end gap-x-10 gap-y-6 px-6 py-6 sm:px-10 sm:py-8">
        <div className="min-w-0 basis-full sm:basis-80 sm:grow">
          <Segments colours={items.map((i) => fill[verdictOf(i)])} />
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
            {legend.map((verdict) => (
              <li key={verdict} className="flex items-center gap-2">
                <span aria-hidden="true" className={`size-3 rounded-sm [print-color-adjust:exact] ${fill[verdict]}`} />
                <span><span className="font-semibold tabular-nums">{count(verdict)}</span> {verdictStyles[verdict].label.toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </div>
        {children}
      </div>
    </section>
  );
}

/** The access line at full width: cut, and ending in the verifier's tick. */
function CutLine() {
  return (
    <div className="my-8 flex items-center sm:my-10">
      <span className="size-5 shrink-0 rounded-full border-[10px] border-current" />
      <span className="w-1/3 border-t-4 border-current" />
      <svg aria-hidden="true" viewBox="0 0 40 40" className="mx-3 size-10 shrink-0" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"><path d="M14 6L8 34M30 6l-6 28" /></svg>
      <span className="grow" />
      <svg aria-hidden="true" viewBox="0 0 56 56" className="size-14 shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="28" cy="28" r="26" className="fill-white stroke-current" strokeWidth="3" />
        <path d="M17 29l8 8 15-17" className="stroke-closed" strokeWidth="5" />
      </svg>
    </div>
  );
}
