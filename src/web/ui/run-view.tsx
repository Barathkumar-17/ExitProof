"use client";
import { useEffect, useState } from "react";
import { pauseFacts } from "../../ai/facts";
import { explainFacts } from "../explain-action";
import { byService } from "../items";
import { providerNames } from "../labels";
import { Explanation } from "./explanation";
import { RunHelp } from "./run-help";
import { RunProgress } from "./run-progress";
import { RunStep } from "./run-step";
import { ServiceMark } from "./service-mark";
import { rows } from "./styles";
import { client, type CaseActions } from "./use-case";

/** null on the server, so the first browser render matches it. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function RunView({ actions }: { actions: CaseActions }) {
  const { view, busy, run } = actions;
  const now = useNow();
  const facts = pauseFacts(view);
  const services = byService(view.steps).map((service) => ({ ...service, stuck: service.items.filter((s) => s.state === "paused") }));
  const first = services.find((s) => s.stuck.length)?.provider;
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <RunProgress view={view} />
      {facts && <Explanation facts={facts} request={explainFacts} />}
      {services.map(({ provider, items, stuck }) => (
        <section key={provider} aria-labelledby={`steps-${provider}`}>
          <h2 id={`steps-${provider}`} className="flex items-center gap-2.5"><ServiceMark provider={provider} className="size-6" />{providerNames[provider]}</h2>
          {stuck.length > 0 && <RunHelp provider={provider} steps={stuck} main={provider === first} busy={busy} onContinue={() => run(() => client.resume(view.id, provider))} />}
          <ol className={rows}>
            {items.map((step) => <RunStep key={step.id} step={step} now={now} busy={busy} onSkip={() => run(() => client.skip(step.id))} />)}
          </ol>
        </section>
      ))}
    </div>
  );
}
