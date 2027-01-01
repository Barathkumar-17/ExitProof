import type { ReactNode } from "react";
import { DoorLeaf, Doorway } from "./figures";

type Props = { headline: string; text?: ReactNode; door?: number; busy?: boolean; children?: ReactNode };

/** A page with one thing to say: loading, missing, closed to you or broken. */
export function StatePage({ headline, text, door = 0, busy = false, children }: Props) {
  return (
    <div className={`scene ${busy ? "is-waiting" : ""}`} role={busy ? "status" : undefined}>
      <div className="phases" />
      <div className="say"><h1>{headline}</h1>{text && <p className="mx-auto max-w-[36rem]">{text}</p>}</div>
      <div className="stage"><div className="door"><Doorway /><DoorLeaf closed={door} proven={false} /></div></div>
      <div className="foot">{children}</div>
    </div>
  );
}
