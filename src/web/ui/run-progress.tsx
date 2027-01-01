import type { CaseView } from "../../core/api";
import { Segments } from "./run-segments";

const colour = (state: string) => (state === "done" ? "bg-work" : state === "failed" ? "bg-open" : state === "paused" ? "bg-[#f0a400]" : "bg-line");

/** Changes first, then a fresh read. Only the read can prove anything. */
export function RunProgress({ view }: { view: CaseView }) {
  const failed = view.steps.filter((s) => s.state === "failed").length;
  const finished = view.steps.filter((s) => s.state === "done").length + failed;
  return (
    <div className="text-center">
      <p role="status" className="text-lg font-bold">{`${finished} of ${view.steps.length} changes finished.${failed ? ` ${failed} ${failed === 1 ? "was" : "were"} not completed.` : ""}`}</p>
      <Segments className="mx-auto mt-2 max-w-xl" colours={view.steps.map((s) => colour(s.state))} />
      <p className="mt-2">{view.status === "verifying" ? "Now every service is being read again. Nothing is proven closed yet." : "Next, every service is read again. Until then, nothing counts as closed."}</p>
    </div>
  );
}
