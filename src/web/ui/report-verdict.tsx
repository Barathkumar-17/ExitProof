import { Time } from "./local-time";
import type { ReactNode } from "react";
import type { Item } from "../items";
import { DoorLeaf, Doorway } from "./scene/figures";

type Props = { leaverName: string; items: Item[]; children?: ReactNode };

/** The answer first. The door is shut and green only when every item is proven closed. */
export function ReportVerdict({ leaverName, items, children }: Props) {
  const gaps = items.filter((i) => i.result?.verdict !== "closed").length, allClosed = items.length > 0 && gaps === 0;
  const lastRead = items.map((i) => i.result?.checkedAt ?? "").sort().at(-1);
  return (
    <section aria-labelledby="verdict" className="flex flex-col items-center gap-x-10 gap-y-4 text-center sm:flex-row sm:text-left [print-color-adjust:exact]">
      <div className="door col-auto row-auto m-0 h-32 shrink-0 print:h-24"><Doorway /><DoorLeaf closed={allClosed ? 1 : 0.26} proven={allClosed} /></div>
      <div className="min-w-0 space-y-2">
        <h2 id="verdict" className="text-3xl leading-tight print:text-2xl">
          {allClosed ? "Every item is proven closed." : items.length === 0 ? "No items were checked."
            : `${gaps} of ${items.length} ${items.length === 1 ? "item" : "items"} ${gaps === 1 ? "is" : "are"} not proven closed.`}
        </h2>
        <p className="break-words"><strong>{leaverName}</strong>{lastRead && <>, last read <Time iso={lastRead} /></>}</p>
        {children}
      </div>
    </section>
  );
}
