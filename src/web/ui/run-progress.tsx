import type { CaseView } from "../../core/api";
import type { Step } from "../items";
import { Segments } from "./run-segments";
import { sidePanel } from "./styles";

const segment = (state: Step["state"]) =>
  state === "done" ? "bg-action" : state === "failed" ? "bg-open" : state === "running" ? "bg-action/50" : "bg-line";

/** Two phases: make the changes, then read every service again. Only the second can prove anything. */
export function RunProgress({ view }: { view: CaseView }) {
  const failed = view.steps.filter((s) => s.state === "failed").length;
  const finished = view.steps.filter((s) => s.state === "done").length + failed;
  const checking = view.status === "verifying";
  return (
    <section aria-labelledby="progress" className={`${sidePanel} lg:col-start-2 lg:row-start-1`}>
      <h2 id="progress">{checking ? "Now checking the results" : "Progress"}</h2>
      <ol className="mt-4 space-y-5">
        <li aria-current={checking ? undefined : "step"}>
          <h3>1. Make the changes</h3>
          <Segments className="mt-2" colours={view.steps.map((s) => segment(s.state))} />
          <p role="status" className="mt-2">{`${finished} of ${view.steps.length} changes finished.${failed ? ` ${failed} ${failed === 1 ? "was" : "were"} not completed.` : ""}`}</p>
        </li>
        <li aria-current={checking ? "step" : undefined} className={checking ? "-mx-2 rounded-lg bg-info-soft p-3" : ""}>
          <h3>2. Read every service again</h3>
          <p className={checking ? "mt-1" : "mt-1 text-muted"}>
            {checking
              ? "The changes have ended. ExitProof is reading each service again to see what is really closed."
              : "Starts when the changes have ended. Until then, nothing counts as closed."}
          </p>
        </li>
      </ol>
    </section>
  );
}
