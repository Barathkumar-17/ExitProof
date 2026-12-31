import type { CaseView, ReportView } from "../../core/api";
import type { Choice, Simulation } from "../../core/prediction";
import { panel, rows } from "./styles";

type Plan = NonNullable<CaseView["plan"]>;
type Outcome = Choice["outcomes"][number];

export function stalePrediction(plan: Plan) {
  const saved = plan.simulation;
  return plan.stale === true || !!saved && (saved.planHash !== plan.hash || !saved.snapshot || !saved.choices[0]);
}

const labels = {
  closed: "Access removed", remaining: "Access remains", transferred: "Work transferred", unknown: "Unknown",
};

function Option({ choice, current, names }: { choice: Choice; current: boolean; names: Map<string, string> }) {
  const counts = { closed: 0, remaining: 0, transferred: 0, unknown: 0 };
  for (const item of choice.outcomes) counts[item.prediction]++;
  return (
    <section className={`${panel} min-w-0 space-y-3 p-4 ${current ? "ring-2 ring-action" : ""}`}>
      <h3>{choice.name}</h3>
      <p className="text-sm font-semibold text-action">{current ? "Selected plan" : "Comparison only"}</p>
      <dl className="space-y-1 text-sm">
        {(["closed", "remaining", "transferred", "unknown"] as const).map(key => (
          <div key={key} className="flex justify-between gap-2">
            <dt>{labels[key]}</dt><dd className="font-semibold tabular-nums">{counts[key]}</dd>
          </div>
        ))}
      </dl>
      {choice.risks.length > 0 && <div className="rounded-lg bg-unknown-soft p-3 text-sm text-unknown">
        <p className="font-semibold">What could break</p>
        <ul className="list-disc pl-4">{choice.risks.map((risk, i) => <li key={i}>{risk}</li>)}</ul>
      </div>}
      <details>
        <summary className="min-h-11 py-2 font-medium">Review predicted changes</summary>
        <ul className={`${rows} text-sm`}>{choice.outcomes.map(outcome => (
          <li className="space-y-1 py-2" key={outcome.itemId}>
            <strong>{names.get(outcome.itemId) ?? "Unavailable item"}</strong>
            <p>{labels[outcome.prediction]}</p>
            <p className="text-muted">{outcome.reason}</p>
          </li>
        ))}</ul>
      </details>
    </section>
  );
}

export function SimulationPreview({ view }: { view: CaseView }) {
  const plan = view.plan;
  if (!plan?.simulation || stalePrediction(plan)) return null;
  const { choices, suggestedIds, gaps } = plan.simulation;
  const names = new Map(view.items.map(item => [item.id, item.label]));
  return (
    <section aria-labelledby="simulation" className="space-y-4 [overflow-wrap:anywhere]">
      <h2 id="simulation" tabIndex={-1} className="scroll-mt-6">Compare possible outcomes</h2>
      <p className="text-muted">Simulation for plan {plan.version}. These estimates use saved evidence. Only a later read can verify the result.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {choices.map((choice, i) => <Option key={i} choice={choice} current={i === 0} names={names} />)}
      </div>
      <div className="rounded-xl bg-info-soft p-4">
        <h3>Smallest suggested key selection</h3>
        <p className="mt-1">{suggestedIds.length ? "Alongside the planned account removals, consider deleting these keys to address the known paths." : "No additional key deletion is suggested for known paths."}</p>
        {suggestedIds.length > 0 && <ul className="list-disc pl-5">{suggestedIds.map(id => <li key={id}>{names.get(id) ?? "Unavailable key"}</li>)}</ul>}
        <p className="mt-2 text-sm">Your selections stay as you chose them. Check deployment dependencies before changing a key.</p>
      </div>
      {gaps.length > 0 && <div className="rounded-xl bg-unknown-soft p-4 text-unknown">
        <h3>What the simulation cannot confirm</h3>
        <ul className="list-disc pl-5">{gaps.map((gap, i) => <li key={i}>{gap}</li>)}</ul>
      </div>}
    </section>
  );
}

function comparison(prediction: Outcome["prediction"] | undefined, result: ReportView["items"][number]["result"]) {
  if (!result || result.verdict === "unknown") return "Unknown";
  const actual = result.verdict === "closed" ? "Closed" : "Still open";
  if (!prediction || prediction === "unknown") return actual;
  const matched = (prediction === "remaining") === (result.verdict === "still_open");
  return matched ? actual : `${actual} (differs from prediction)`;
}

export function SimulationResults({ simulation, report }: { simulation: Simulation; report: ReportView }) {
  const choice = simulation.choices[0];
  if (!choice) return null;
  const predicted = new Map(choice.outcomes.map(item => [item.itemId, item]));
  return (
    <section aria-labelledby="comparison" className="space-y-4 [overflow-wrap:anywhere]">
      <h2 id="comparison">Prediction and verification</h2>
      <p className="text-muted">The last column shows the latest checks. A prediction alone never proves access ended.</p>
      <div className={panel}>
        <table className="w-full table-fixed text-left text-sm">
          <caption className="sr-only">Approved plan compared with each verified result</caption>
          <thead><tr>{["Item", "Prediction", "Latest check"].map(label => <th key={label} scope="col" className="p-3">{label}</th>)}</tr></thead>
          <tbody>{report.items.map(item => {
            const prediction = predicted.get(item.id)?.prediction;
            return <tr key={item.id} className="border-t border-line align-top">
              <th className="p-3 font-medium" scope="row">{item.label}</th>
              <td className="p-3">{prediction ? labels[prediction] : "Not simulated"}</td>
              <td className="p-3">{comparison(prediction, item.result)}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>
  );
}
