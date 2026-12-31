import { panel, rows } from "../src/web/ui/styles";

/** Quiet shapes hold the layout while the page loads. */
export default function Loading() {
  return (
    <>
      <p role="status" className="text-muted">Loading the page.</p>
      <div aria-hidden="true">
        <div className="mt-4 h-10 max-w-md rounded-lg bg-line" />
        <div className="mt-4 h-5 max-w-xl rounded bg-line/60" />
        <div className={`${panel} ${rows} mt-10`}>
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-center justify-between gap-6 px-5 py-6">
              <div className="h-5 w-40 rounded bg-line" /><div className="h-5 w-24 rounded bg-line/60" />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
