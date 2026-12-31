const steps = [["review", "Review the plan"], ["run", "Remove access"], ["report", "See the proof"]] as const;

export function ProgressSteps({ current }: { current: "review" | "run" | "report" }) {
  const at = steps.findIndex(([id]) => id === current);
  return (
    <ol aria-label="Progress" className="sm:grid sm:grid-cols-3 sm:gap-2">
      {steps.map(([id, label], index) => (
        <li key={id} aria-current={index === at ? "step" : undefined}
          className={`border-t-4 pt-2 text-sm ${index === at ? "" : "hidden sm:block"} ${index === at ? "border-action font-semibold" : index < at ? "border-action/40 text-muted" : "border-line text-muted"}`}>
          {index + 1}. {label}
          <span className="sr-only">{index < at ? " (done)" : ""}</span>
        </li>
      ))}
    </ol>
  );
}
