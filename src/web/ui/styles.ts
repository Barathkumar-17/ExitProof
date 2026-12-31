const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60";
/** Use once per screen. */
export const primaryButton = `${button} bg-action text-white hover:bg-action-strong`;
export const secondaryButton = `${button} border border-muted/50 bg-surface text-ink hover:border-ink`;
export const textLink = "font-semibold text-action underline decoration-muted/50 underline-offset-4 hover:decoration-action";
export const panel = "rounded-xl border border-line bg-surface";
export const rows = "divide-y divide-line";
/** Main column with the "what you do now" panel beside it. The panel comes first on phones when it holds the decision. */
export const withSide = "grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start";
export const sidePanel = "rounded-xl border border-line bg-surface p-5 lg:sticky lg:top-6";
