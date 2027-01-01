import type { CaseView } from "../../core/api";
import type { Choice } from "../../core/prediction";
import { formatTime } from "../view";
import { gapText } from "./path-explorer";
import { rows } from "./styles";

type Plan = NonNullable<CaseView["plan"]>;
type Outcome = Choice["outcomes"][number];

export function stalePrediction(plan: Plan) {
  const saved = plan.simulation;
  return plan.stale === true || !!saved && (saved.planHash !== plan.hash || !saved.snapshot || !saved.choices[0]);
}

const names: Record<string, string> = {
  "Current plan": "Your plan", "Keep all keys": "Keep every key", "Delete all keys": "Cut every key", "Minimum for known paths": "Cut only known keys",
};
const words: Record<Outcome["prediction"], string> = { closed: "cut", remaining: "stay open", transferred: "moved", unknown: "unknown" };
const order = ["remaining", "unknown", "closed", "transferred"] as const;
/** Saved risks carry an exact time. Show it the way the rest of the app does. */
const readable = (text: string) => text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, (time) => formatTime(time));

/** Choices that cut the same keys are one choice. The first is the plan on screen. */
function distinct(choices: Choice[]) {
  const seen = new Map<string, { choice: Choice; also: string[] }>();
  for (const choice of choices) {
    const id = [...choice.selectedKeyIds].sort().join(), same = seen.get(id), name = names[choice.name] ?? choice.name;
    if (same) same.also.push(name); else seen.set(id, { choice, also: [] });
  }
  return [...seen.values()];
}

function Option({ choice, also, current, labels }: { choice: Choice; also: string[]; current: boolean; labels: Map<string, string> }) {
  const count = (kind: Outcome["prediction"]) => choice.outcomes.filter((o) => o.prediction === kind).length;
  return (
    <li className={`min-w-0 space-y-4 rounded-3xl p-5 ${current ? "bg-ground" : "bg-info-soft"}`}>
      <div>
        <h3 className="text-xl">{names[choice.name] ?? choice.name}</h3>
        <p className="min-h-[1.5em] text-muted">{also.length ? `Same as: ${also.map((name) => name.toLowerCase()).join(", ")}` : current ? "What you chose" : "Only to compare"}</p>
      </div>
      <ul>
        {order.filter((kind) => count(kind) > 0).map((kind) => (
          <li key={kind} className={kind === "remaining" ? "font-bold text-open" : kind === "unknown" ? "font-bold text-unknown" : ""}>{count(kind)} {kind === "remaining" && count(kind) === 1 ? "stays open" : words[kind]}</li>
        ))}
      </ul>
      <div>
        <h4 className="font-sans font-bold">Could break</h4>
        {choice.risks.length ? <ul className="space-y-1 text-unknown">{choice.risks.map((risk, i) => <li key={i}>{readable(risk)}</li>)}</ul> : <p>Nothing known.</p>}
      </div>
      <details>
        <summary className="min-h-11 py-2.5 font-bold">Each item</summary>
        <ul className={rows}>{choice.outcomes.map((outcome) => (
          <li className="py-2" key={outcome.itemId}><strong className="block">{labels.get(outcome.itemId) ?? "Unknown item"}: {outcome.prediction === "remaining" ? "stays open" : words[outcome.prediction]}</strong>{outcome.reason}</li>
        ))}</ul>
      </details>
    </li>
  );
}

export function SimulationPreview({ view }: { view: CaseView }) {
  const plan = view.plan;
  if (!plan?.simulation || stalePrediction(plan)) return null;
  const { choices, suggestedIds, gaps } = plan.simulation;
  const labels = new Map(view.items.map((item) => [item.id, item.label]));
  return (
    <section aria-labelledby="simulation" className="space-y-4 [overflow-wrap:anywhere]">
      <div>
        <h2 id="simulation" tabIndex={-1} className="scroll-mt-6">What could break</h2>
        <p className="mt-1">A prediction from saved evidence. Only a fresh read can prove the result.</p>
      </div>
      <ul className="grid items-start gap-3 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
        {distinct(choices).map(({ choice, also }, i) => <Option key={choice.name} choice={choice} also={also} current={i === 0} labels={labels} />)}
      </ul>
      <p>{suggestedIds.length ? `The fewest keys to cut for every known path: ${suggestedIds.map((id) => labels.get(id) ?? "an unknown key").join(", ")}. Check what uses a key first.` : "No key needs cutting for the known paths."}</p>
      {gaps.length > 0 && <div className="text-unknown">
        <h3>What this can’t tell you</h3>
        <ul className="list-disc pl-5">{[...new Set(gaps.map(gapText))].map((gap) => <li key={gap}>{gap}</li>)}</ul>
      </div>}
    </section>
  );
}
