import { AccessLine, type LineState } from "./access-line";
import { panel } from "./styles";

type Step = { name: string; state: LineState; short: string; full: string };
/** Same names and order as the progress steps at the top of every offboarding. */
const steps: Step[] = [
  { name: "Review", state: "connected", short: "You choose what goes.", full: "ExitProof lists the accounts, keys and open work it can find for this person. You choose what goes, and nothing changes until you approve." },
  { name: "Remove", state: "cut", short: "ExitProof makes the changes.", full: "ExitProof makes only the changes you approved, and hands open work to the person taking over." },
  { name: "Prove", state: "closed", short: "Every item is read again.", full: "Every item is read again. It counts as closed only when that new read shows it. Anything else is marked still open or unknown." },
];

/** Compact once there are offboardings to work on, so the list stays near the top. */
export function HowItWorks({ compact }: { compact: boolean }) {
  return (
    <section aria-labelledby="how-it-works" className={compact ? "mt-8" : "mt-12"}>
      <h2 id="how-it-works" className={compact ? "sr-only" : ""}>How it works</h2>
      <ol className={compact ? "grid gap-3 border-y border-line py-4 sm:grid-cols-3 sm:gap-6" : "mt-4 grid gap-8 sm:grid-cols-3"}>
        {steps.map(({ name, state, short, full }, index) => compact ? (
          <li key={name} className="flex items-center gap-4">
            <AccessLine state={state} />
            <div><p className="font-semibold">{index + 1}. {name}</p><p className="text-sm text-muted">{short}</p></div>
          </li>
        ) : (
          <li key={name}>
            <AccessLine state={state} />
            <h3 className="mt-3">{index + 1}. {name}</h3>
            <p className="mt-1 text-muted">{full}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

type Line = { state: LineState; name: string; meaning?: string; result: string };
const before: Line[] = [
  { state: "cut", name: "Account", meaning: "Let them into your code", result: "Removed" },
  { state: "connected", name: "Deploy key", meaning: "Lets a computer copy your code", result: "Still works" },
];
const after: Line[] = [
  { state: "closed", name: "Account", result: "Proven closed" },
  { state: "closed", name: "Deploy key", result: "Proven closed" },
];

function Lines({ list }: { list: Line[] }) {
  return (
    <ul className="mt-3 grid gap-3">
      {list.map(({ state, name, meaning, result }) => (
        <li key={name} className="flex items-center gap-4">
          <AccessLine state={state} />
          <span className="flex-1"><span className="block font-medium">{name}</span>{meaning && <span className="block text-sm text-muted">{meaning}</span>}</span>
          <span className={`whitespace-nowrap text-right ${state === "closed" ? "font-semibold text-closed" : state === "connected" ? "font-semibold" : "text-muted"}`}>{result}</span>
        </li>
      ))}
    </ul>
  );
}

/** Why ExitProof exists, as one picture. Made-up example, never case data. */
export function KeyExample() {
  return (
    <figure className={panel}>
      <figcaption className="px-5 pt-4 text-sm text-muted">Example, not a real person</figcaption>
      <div className="px-5 pb-4 pt-1">
        <p className="text-xl font-bold tracking-tight">Their account is gone. Their key still works.</p>
        <Lines list={before} />
      </div>
      <div className="border-t border-line px-5 py-4">
        <p className="font-semibold">After ExitProof</p>
        <Lines list={after} />
      </div>
    </figure>
  );
}
