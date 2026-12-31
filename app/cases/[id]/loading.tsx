import { panel, rows } from "../../../src/web/ui/styles";

/** Holds the offboarding screen's layout: three steps, the title, then the list of items. */
export default function Loading() {
  return (
    <>
      <div aria-hidden="true" className="grid grid-cols-3 gap-2 sm:gap-4">
        {[0, 1, 2].map((step) => <div key={step} className="h-14 border-t-4 border-line pt-3"><div className="h-4 w-20 max-w-full rounded bg-line/60" /></div>)}
      </div>
      <p role="status" className="mt-8 text-muted">Loading this offboarding.</p>
      <div aria-hidden="true">
        <div className="mt-3 h-10 max-w-md rounded-lg bg-line" />
        <div className="mt-3 h-5 max-w-lg rounded bg-line/60" />
        <div className={`${panel} ${rows} mt-8`}>
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex items-center gap-4 px-5 py-6">
              <div className="h-5 w-18 rounded bg-line/60" /><div className="h-5 w-40 rounded bg-line" />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
