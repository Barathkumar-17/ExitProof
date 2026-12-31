const steps = [["review", "Review", "You choose what goes"], ["run", "Remove", "ExitProof makes the changes"], ["report", "Prove", "Every item is read again"]] as const;

export function ProgressSteps({ current }: { current: "review" | "run" | "report" }) {
  const at = steps.findIndex(([id]) => id === current);
  return (
    <ol aria-label="Progress" className="grid grid-cols-3 gap-2 sm:gap-4 print:hidden">
      {steps.map(([id, label, detail], index) => (
        <li key={id} aria-current={index === at ? "step" : undefined} className={`border-t-4 pt-2 ${index <= at ? "border-action" : "border-line"} ${index === at ? "" : "text-muted"}`}>
          <span className={index === at ? "font-bold" : "font-medium"}>{index + 1}. {label}</span>
          <span className="sr-only">{index < at ? " (done)" : ""}</span>
          <span className="hidden text-sm text-muted sm:block">{detail}</span>
        </li>
      ))}
    </ol>
  );
}
