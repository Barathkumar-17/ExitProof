"use client";
import { useState, type ReactNode } from "react";
import type { Connector, Route } from "../../core/connector";
import { formatTime } from "../view";
import { secondaryButton } from "./styles";

type Result = NonNullable<Connector["result"]>;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const box = "rounded-3xl bg-surface p-5 sm:p-7";

export const serviceName = (service: string) => service.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");

/** The route each half of the draft uses. */
const routesOf = ({ routes, draft }: Connector) => ({
  accounts: routes.find((route) => route.routeId === draft.accounts.routeId),
  access: routes.find((route) => route.routeId === draft.access.routeId),
});

export type Stage = "failed" | "waiting" | "ready" | "partial" | "read";
export function stageOf(connector: Connector): Stage {
  const { accounts, access } = routesOf(connector);
  if (!accounts || !access || connector.tests.some((test) => !test.passed)) return "failed";
  if (!connector.approved) return "waiting";
  if (!connector.result) return "ready";
  return connector.result.complete && !connector.result.gaps.length ? "read" : "partial";
}
export const stageLabels: Record<Stage, string> = {
  failed: "Failed its checks", waiting: "Waiting for you", ready: "Ready to scan", partial: "Partly read", read: "Read in full",
};

export function headlineFor(connector: Connector) {
  const name = serviceName(connector.service);
  return {
    failed: `The ${name} draft failed`, waiting: `Let ExitProof read ${name}?`, ready: `${name} is plugged in`,
    partial: `Only part of ${name} was read`, read: `${count(connector.result?.accounts.length ?? 0, "account")} found in ${name}`,
  }[stageOf(connector)];
}

export function ConnectorView({ connector }: { connector: Connector }) {
  const { tests, gaps, result, approved } = connector;
  const failed = tests.filter((test) => !test.passed).length, stage = stageOf(connector);
  return (
    <div className="relative z-[4] mt-6 w-full max-w-[60rem] space-y-4 pb-8 text-left [overflow-wrap:anywhere]">
      <ol aria-label="Who did what" className="flex flex-wrap justify-center gap-2">
        <Role who="AI">{connector.simulated ? "drafted it (simulated)" : "drafted it"}</Role>
        <Role who="Checks" tone={failed ? "bg-open-soft text-open" : undefined}>{failed ? `${failed} of ${tests.length} failed` : `${tests.length} of ${tests.length} passed`}</Role>
        {stage === "failed" ? <Role who="You">nothing to approve</Role>
          : approved ? <Role who="Admin">approved it</Role>
          : <Role who="You" tone="bg-unknown-soft text-unknown">decide</Role>}
      </ol>
      {result && <Found result={result} />}
      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <Reads connector={connector} />
        <section aria-labelledby="checks" className={box}>
          <h2 id="checks">Checks</h2>
          <p className="mt-1">Fixed tests on made-up replies. AI does not mark its own work.</p>
          <ul className="mt-3 space-y-2">{tests.map((test, n) => (
            <li key={n} className="flex items-start justify-between gap-4">
              <span className="min-w-0 [overflow-wrap:anywhere]">{test.name}</span><strong className={`shrink-0 ${test.passed ? "" : "text-open"}`}>{test.passed ? "Passed" : "Failed"}</strong>
            </li>
          ))}</ul>
        </section>
      </div>
      {gaps.length > 0 && <Gaps title="What it cannot tell you" gaps={gaps} />}
    </div>
  );
}

function Role({ who, tone = "bg-surface", children }: { who: string; tone?: string; children: ReactNode }) {
  return <li className={`rounded-full px-5 py-2 ${tone}`}><strong>{who}</strong> {children}</li>;
}

function Gaps({ title, gaps }: { title: string; gaps: string[] }) {
  return (
    <section className="rounded-3xl bg-unknown-soft p-5 text-unknown sm:p-7">
      <h2>{title}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">{gaps.map((gap, n) => <li key={n}>{gap}</li>)}</ul>
    </section>
  );
}

function Reads({ connector }: { connector: Connector }) {
  const { draft } = connector, { accounts, access } = routesOf(connector);
  const shared = { List: "list", "Row ID": "id", "Next page": "next" } as const;
  const fields = (half: typeof draft.accounts) => Object.entries(shared).map(([label, key]) => [label, half[key]] as const);
  return (
    <section aria-labelledby="reads" className={box}>
      <h2 id="reads">What it reads</h2>
      <ul className="mt-3 space-y-4">
        <Read title="Who has an account" route={accounts} />
        <Read title="What each account can reach" route={access} />
      </ul>
      <p className="mt-4 font-bold">It only reads (GET). It cannot change or remove anything.</p>
      <details className="mt-2">
        <summary className="flex min-h-11 items-center underline underline-offset-4">See how the fields match</summary>
        {([["Accounts", fields(draft.accounts)], ["Access", [...fields(draft.access), ["Belongs to account", draft.access.account]]]] as const).map(([title, pairs]) => (
          <div key={title} className="mt-2">
            <h3>{title}</h3>
            <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1">{pairs.map(([label, field]) => (
              <div key={label} className="contents"><dt>{label}</dt><dd className="font-mono text-base">{field}</dd></div>
            ))}</dl>
          </div>
        ))}
        <p className="mt-3">It reads page by page, and only trusts a list that reached its end.</p>
      </details>
    </section>
  );
}

function Read({ title, route }: { title: string; route: Route | undefined }) {
  if (!route) return <li><h3>{title}</h3><p className="font-bold text-open">The draft names a list that was not offered.</p></li>;
  return (
    <li>
      <h3>{title}</h3>
      <p className="font-mono text-base">GET {route.path}</p>
      <p>Needs permission: <strong>{route.permission}</strong></p>
    </li>
  );
}

const SHOWN = 20;
function Found({ result }: { result: Result }) {
  const [all, setAll] = useState(false);
  const full = result.complete && !result.gaps.length, listed = new Set(result.accounts);
  const people = [...new Set([...result.accounts, ...result.access.map((row) => row.account)])];
  const reach = new Map<string, string[]>();
  for (const row of result.access) reach.set(row.account, [...(reach.get(row.account) ?? []), row.id]);
  return (
    <>
      {!full && <Gaps title="Some of it is missing" gaps={result.gaps.length ? [...result.gaps, "An account or access missing here may still exist."] : ["The lists did not reach their end. An account or access missing here may still exist."]} />}
      <section aria-labelledby="found" className={box}>
        <h2 id="found">{full ? "Accounts and access" : "What was read"}</h2>
        <p className="mt-1">{count(result.accounts.length, "account")}, {count(result.access.length, "access row")}. Read {formatTime(result.time)}. Nothing was changed.</p>
        {people.length > 0 && <ul className="mt-3 divide-y divide-line">{people.slice(0, all ? undefined : SHOWN).map((account) => {
          const rows = reach.get(account);
          return (
            <li key={account} className="grid gap-x-6 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <h3>{account}{!listed.has(account) && <span className="block font-sans text-base font-normal text-unknown">Not in the account list</span>}</h3>
              <p>{rows ? `Can reach ${rows.join(", ")}` : full ? "No access listed" : "No access read yet. It may still have some."}</p>
            </li>
          );
        })}</ul>}
        {people.length > SHOWN && !all && <button type="button" className={`${secondaryButton} mt-3`} onClick={() => setAll(true)}>Show all {people.length}</button>}
      </section>
    </>
  );
}
