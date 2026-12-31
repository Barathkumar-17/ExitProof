// The one picture used on every screen: a line from the person to the thing they can reach.
export type LineState = "connected" | "kept" | "cutting" | "waiting" | "cut" | "closed" | "still_open" | "unknown";

const colour: Record<LineState, string> = {
  connected: "text-ink", kept: "text-unknown", cutting: "text-action", waiting: "text-unknown",
  cut: "text-action", closed: "text-closed", still_open: "text-open", unknown: "text-unknown",
};

/** Decoration only. Always put the state in words beside it. */
export function AccessLine({ state, className = "" }: { state: LineState; className?: string }) {
  const parted = state === "cut" || state === "closed";
  return (
    <svg aria-hidden="true" viewBox="0 0 72 20" className={`h-5 w-18 shrink-0 ${colour[state]} ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="5" cy="10" r="4" fill="currentColor" stroke="none" />
      {parted ? <path d="M9 10h16" /> : (
        <path d="M9 10h46" strokeDasharray={state === "cutting" ? "5 3" : state === "unknown" || state === "waiting" ? "1 5" : undefined}
          className={state === "cutting" ? "animate-travel" : undefined} />
      )}
      {parted && <path d="M30 5l-2 10M36 5l-2 10" />}
      {state === "closed"
        ? <><circle cx="60" cy="10" r="9" fill="currentColor" stroke="none" /><path d="M56 10.3l2.8 2.8 5.2-5.8" stroke="#fff" /></>
        : <rect x="55" y="4" width="12" height="12" rx="3" fill={parted ? "none" : "currentColor"} />}
    </svg>
  );
}
