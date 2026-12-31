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
import { panel, rows, withSide } from "./styles";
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
  return (
    <div className="space-y-8">
      <RunHelp steps={view.steps} busy={busy} onContinue={(provider) => run(() => client.resume(view.id, provider))} />
      <div className={withSide}>
        {/* First in reading order, so phones show progress before the long list. */}
        <RunProgress view={view} />
        <section aria-labelledby="steps" className="min-w-0 lg:col-start-1 lg:row-start-1">
          <h2 id="steps">Changes</h2>
          <p className="max-w-prose text-muted">{view.status === "verifying" ? "The changes have ended. None is proven closed yet." : "Each service runs on its own. In each one, access is removed before work is moved."}</p>
          <div className={`${panel} ${rows} mt-4`}>
            {byService(view.steps).map(({ provider, items }) => (
              <section key={provider} aria-labelledby={`steps-${provider}`}>
                <h3 id={`steps-${provider}`} className="flex items-center gap-2 px-5 pt-5"><ServiceMark provider={provider} />{providerNames[provider]}</h3>
                <ol className={rows}>
                  {items.map((step) => <RunStep key={step.id} step={step} now={now} busy={busy} onSkip={() => run(() => client.skip(step.id))} />)}
                </ol>
              </section>
            ))}
          </div>
          {facts && <div className="mt-6"><Explanation facts={facts} request={explainFacts} /></div>}
        </section>
      </div>
    </div>
  );
}
