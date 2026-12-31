import type { CaseView } from "../../core/api";
import { actionLabels, providerNames, stepStateStyles } from "../labels";
import { StatusBadge } from "./status-badge";
import { panel, rows } from "./styles";

export function RunView({ view }: { view: CaseView }) {
  const finished = view.steps.filter((s) => s.state === "done" || s.state === "failed").length;
  return (
    <section aria-labelledby="steps">
      <h2 id="steps">Changes</h2>
      <p role="status" className="text-muted">
        {view.status === "verifying" ? "Changes have ended. Each service is being read again." : `${finished} of ${view.steps.length} steps have ended.`}
      </p>
      <ol className={`${panel} ${rows} mt-2`}>
        {view.steps.map((step) => (
          <li key={step.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
            <span>
              <span className="block font-medium">{step.label}</span>
              <span className="block text-sm text-muted">{providerNames[step.provider]}: {actionLabels[step.actionId]}</span>
            </span>
            <StatusBadge status={stepStateStyles[step.state]} />
          </li>
        ))}
      </ol>
    </section>
  );
}
