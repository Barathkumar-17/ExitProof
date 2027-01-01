"use client";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { actions, type ActionId } from "../../core/contracts";
import type { PathNode, PathEdge, PathReport } from "../../core/paths";
import { providerNames } from "../labels";
import { plural } from "../scene";
import { formatTime } from "../view";
import { Head } from "./head";
import { rows, secondaryButton } from "./styles";

const kinds: Record<PathNode["kind"], string> = {
  person: "Person", account: "Account", membership: "Membership", credential: "Key",
  repository: "Repository", project: "Project", app: "App", work: "Work",
};
const confidence: Record<PathEdge["confidence"], string> = { observed: "Seen", inferred: "Likely, not proven", unknown: "Not known" };
const pageSize = 12, manyPaths = 12;
const field = "min-h-11 rounded-full bg-surface px-4";
type Trace = { number: number; survives: boolean; nodes: PathNode[]; edges: PathEdge[] };

/** Paths that do not need the account come first, and the numbers follow that order. */
function indexReport(report: PathReport): Trace[] {
  const nodes = new Map(report.nodes.map((node) => [node.id, node])), edges = new Map(report.edges.map((edge) => [edge.id, edge]));
  return [...report.paths].sort((a, b) => Number(b.survives) - Number(a.survives)).map((path, i) => ({
    number: i + 1, survives: path.survives, nodes: path.nodes.map((id) => nodes.get(id)!), edges: path.edges.map((id) => edges.get(id)!),
  }));
}

export function matchingPaths(paths: Trace[], text: string, kind: string, route: string) {
  const query = text.trim().toLowerCase();
  return paths.filter(path =>
    (route === "all" || (route === "bypass") === path.survives) &&
    (!kind || path.nodes.some(node => node.kind === kind)) &&
    (!query || path.nodes.some(node => `${node.label} ${words(node.label)}`.toLowerCase().includes(query)) ||
      path.edges.some(edge => `${edge.source} ${source(edge.source)}`.toLowerCase().includes(query))));
}

const named = (text: string) => text.replace(/^(github|clerk|asana)\b/, (code) => providerNames[code as keyof typeof providerNames]);
const relations: Record<string, string> = { member: "Member of", invitation: "Invited to", outside: "Outside collaborator in", project: "Member of project" };
const words = (label: string) => named(label).replace(/^(member|invitation|outside|project) \/ /, (_, kind: string) => `${relations[kind]} `).replace(" / ", ": ");
const source = (code: string) => (Object.hasOwn(actions, code) ? providerNames[actions[code as ActionId].provider] 
  : named(code).replace(/^(GitHub|Clerk|Asana) \w+$/, "$1"));

const gaps: [RegExp, (found: string, more: string) => string][] = [
  [/^(.+) could not establish a relationship\.$/, (from) => `${source(from)} doesn’t show who holds at least one of these.`],
  [/^Unknown owner for (?:Deploy key: )?(.+)$/, (item) => `Nobody knows who added ${item}.`],
  [/^Owner not checked for (.+) \/ (.+)\.$/, (place, id) => `Nobody is named on ${id} in ${place}.`],
  [/^Missing snapshot for (.+)$/, (item) => `There is no saved evidence for ${item}, so it isn’t shown.`],
  [/^Insufficient discovery evidence for (.+)\.$/, (item) => `There isn’t enough evidence about ${item}.`],
  [/^Outside collaborators, copied data and Asana task collaborators are outside the case check\.$/, () => "Outside collaborators, copied data and Asana task collaborators are not checked."],
  [/^Organization membership does not establish individual repository rights\. Work assignments are checked during case discovery\.$/, () => "Being in the GitHub organization doesn’t show which repositories someone can open. Open work is only checked in an exit."],
  [/^Clerk account inventory does not establish active sessions\.$/, () => "Clerk shows who has an account, not who is signed in."],
  [/^An edge refers to a missing resource\.$/, () => "One saved link points to something that is missing."],
  [/^Conflicting (?:node|edge) identity\./, () => "Two saved records disagree. Check the service."],
  [/^Path enumeration reached a safety limit\./, () => "There were too many ways to follow them all. The rest are not checked."],
  [/^No discovery evidence available\.$/, () => "There is no saved evidence yet."],
];
/** Saved gaps are short codes of a kind. Each one is still shown, in plain words when there are some. */
export function gapText(gap: string): string {
  for (const [pattern, say] of gaps) { const found = pattern.exec(gap); if (found) return say(found[1] ?? "", found[2] ?? ""); }
  return words(gap);
}

/** The string itself: the person, each step, then the thing reached. */
function Steps({ trace }: { trace: Trace }) {
  const { nodes, edges, survives } = trace;
  // A membership and the thing it opens often share one name. Say it once.
  const steps = nodes.map((node, i) => ({ node, unsure: edges[i - 1]?.confidence === "unknown" })).filter(({ node }, i) => node.label !== nodes[i + 1]?.label);
  return (
    <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center">
      {steps.map(({ node, unsure }, i) => {
        const line = `border-dashed ${unsure ? "border-[#f0a400]" : `border-solid ${survives ? "border-[#e8452c]" : "border-ink"}`}`;
        return (
          <Fragment key={node.id}>
            {i > 0 && <span aria-hidden="true" className={`ml-[1.4rem] h-4 w-0 border-l-4 sm:ml-0 sm:h-0 sm:w-auto sm:min-w-6 sm:flex-1 sm:border-t-4 sm:border-l-0 ${line}`} />}
            {i === 0 ? (
              <span className="flex min-w-0 items-center gap-3 sm:w-52"><Head name={node.label === "Unknown owner" ? null : node.label} className="w-12" /><span className="font-display text-xl leading-tight font-bold">{words(node.label)}</span></span>
            ) : (
              <span className="flex min-w-0 items-center gap-3 sm:max-w-64 sm:gap-2.5 sm:px-0">
                <span aria-hidden="true" className={`mx-3.5 size-5 shrink-0 rounded-full border-4 border-ink sm:mx-0 ${i === steps.length - 1 ? survives ? "bg-[#e8452c]" : "bg-ink" : "bg-surface"}`} />
                <span className="min-w-0 sm:pr-2.5"><span className="sr-only">, then </span><span className={i === steps.length - 1 ? "font-bold" : ""}>{words(node.label)}</span></span>
              </span>
            )}
          </Fragment>
        );
      })}
    </span>
  );
}

function Evidence({ trace, id }: { trace: Trace; id: string }) {
  return (
    <section id={id} aria-label={`Path ${trace.number} evidence`} className="rounded-3xl bg-surface px-5 py-2 sm:px-7">
      <ol className={rows}>
        {trace.edges.map((edge, i) => (
          <li key={edge.id} className="grid gap-x-6 py-3 sm:grid-cols-2">
            <p className="font-bold">{words(trace.nodes[i]!.label)} to {words(trace.nodes[i + 1]!.label)}</p>
            <div>
              <p>{edge.evidence}</p>
              <p className="text-muted">{confidence[edge.confidence]}. {source(edge.source)}, <time dateTime={edge.time}>{formatTime(edge.time)}</time></p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

type ViewProps = { paths: Trace[]; selected: number | null; select: (number: number | null) => void };
const evidenceId = (path: Trace) => `path-${path.number}`;
const toggle = (path: Trace, { selected, select }: ViewProps) => ({
  type: "button" as const, "aria-expanded": path.number === selected, "aria-controls": path.number === selected ? evidenceId(path) : undefined,
  onClick: () => select(path.number === selected ? null : path.number),
});

function Diagram(props: ViewProps) {
  return [true, false].map((survives) => {
    const list = props.paths.filter((path) => path.survives === survives);
    return list.length > 0 && (
      <section key={String(survives)} aria-labelledby={`survives-${survives}`} className="pt-2">
        <h2 id={`survives-${survives}`} className={survives ? "text-open" : ""}>{survives ? "Survives" : "Needs the account"}</h2>
        <p>{survives ? "Deleting the account alone may leave these open." : "Deleting the account should end these. Only a fresh read can prove it."}</p>
        <ul className="mt-2 divide-y-2 divide-line">
          {list.map((path) => (
            <li key={path.number} className="py-1">
              <button {...toggle(path, props)} className="group flex w-full items-center gap-4 rounded-3xl py-3 text-left hover:bg-surface/50 sm:px-3">
                <Steps trace={path} />
                <svg aria-hidden="true" viewBox="0 0 16 16" className="size-5 shrink-0 self-start transition-transform group-aria-expanded:rotate-180 max-sm:mt-5 sm:self-center"><path d="M3 5.5L8 10.5L13 5.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                <span className="sr-only">Evidence</span>
              </button>
              {path.number === props.selected && <div className="pb-3"><Evidence trace={path} id={evidenceId(path)} /></div>}
            </li>
          ))}
        </ul>
      </section>
    );
  });
}

export function PathTable(props: ViewProps) {
  return (
    <div className="rounded-3xl bg-surface px-4 py-2 sm:px-7">
      <table className="w-full table-fixed text-left text-base">
        <caption className="sr-only">Access paths. Choose one to see its evidence.</caption>
        <thead>
          <tr className="text-muted"><th scope="col" className="w-20 py-3 font-normal">Path</th><th scope="col" className="py-3 font-normal">Steps in order</th>
            <th scope="col" className="w-1/3 py-3 font-normal">Without the account</th></tr>
        </thead>
        <tbody className={rows}>
          {props.paths.map((path) => (
            <Fragment key={path.number}>
              <tr className="align-top">
                <th scope="row"><button {...toggle(path, props)} className="min-h-11 font-bold underline underline-offset-4">Path {path.number}</button></th>
                <td className="py-2.5 pr-3">
                  <ol>{path.nodes.map((node, i) => <li key={i}><span className="text-muted">{kinds[node.kind]}:</span> {words(node.label)}</li>)}</ol>
                </td>
                <td className={`py-2.5 ${path.survives ? "font-bold text-open" : ""}`}>{path.survives ? "May stay open" : "Should end"}</td>
              </tr>
              {path.number === props.selected && <tr><td colSpan={3}><Evidence trace={path} id={evidenceId(path)} /></td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function headline(traces: Trace[], account: string): string {
  const surviving = traces.filter((path) => path.survives).length;
  if (!traces.length) return "No paths found";
  return surviving ? `${plural(surviving, "way")} ${surviving === 1 ? "survives" : "survive"} deleting ${account}` : `Every known way needs ${account}`;
}

/** children: where this picture comes from and how to leave it. */
export function PathExplorer({ report, account = "the account", children }: { report: PathReport; account?: string; children?: ReactNode }) {
  const traces = useMemo(() => indexReport(report), [report]);
  const [query, setQuery] = useState(""), [kind, setKind] = useState(""), [route, setRoute] = useState("all");
  const [table, setTable] = useState(false), [start, setStart] = useState(0);
  const [selected, select] = useState<number | null>(traces[0]?.survives ? 1 : null);
  const matches = matchingPaths(traces, query, kind, route), offset = start >= matches.length ? 0 : start;
  const paths = matches.slice(offset, offset + pageSize);
  const narrow = (change: () => void) => { change(); setStart(0); select(null); };
  const View = table ? PathTable : Diagram;
  return (
    <div className="mx-auto max-w-5xl space-y-6 [overflow-wrap:anywhere]">
      <header className="text-center"><h1>{headline(traces, account)}</h1>{children}</header>
      {traces.length > 0 && <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-3">
        {traces.length > manyPaths && <>
          <input type="search" aria-label="Search paths" placeholder="Search" className={`${field} w-48 placeholder:text-muted`} value={query} onChange={(e) => narrow(() => setQuery(e.target.value))} />
          <select aria-label="Goes through" className={field} value={kind} onChange={(e) => narrow(() => setKind(e.target.value))}>
            <option value="">Any step</option>{Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <select aria-label="Without the account" className={field} value={route} onChange={(e) => narrow(() => setRoute(e.target.value))}>
            <option value="all">All paths</option><option value="bypass">Survives</option><option value="uses">Needs the account</option>
          </select>
          <p role="status">{matches.length} of {traces.length}</p>
        </>}
        <div className="flex rounded-full bg-surface p-1" role="group" aria-label="Show as">
          {[false, true].map((choice) => <button key={String(choice)} type="button" aria-pressed={table === choice} onClick={() => setTable(choice)}
            className="min-h-11 rounded-full px-5 font-bold aria-pressed:bg-ink aria-pressed:text-white">{choice ? "Table" : "Strings"}</button>)}
        </div>
      </div>}
      {paths.length > 0 ? <View paths={paths} selected={selected} select={select} />
        : <p className="text-center">{traces.length ? "Nothing matches. Change the search." : "Nothing could be traced from the saved evidence. This does not prove access is closed."}</p>}
      {matches.length > pageSize && <div className="flex flex-wrap items-center justify-center gap-4">
        <button type="button" className={secondaryButton} disabled={!offset} onClick={() => setStart(offset - pageSize)}>Previous</button>
        <span role="status">{offset + 1}–{offset + paths.length} of {matches.length}</span>
        <button type="button" className={secondaryButton} disabled={offset + pageSize >= matches.length} onClick={() => setStart(offset + pageSize)}>Next</button>
      </div>}
      {(report.limited || report.gaps.length > 0) && <section aria-labelledby="not-checked" className="rounded-3xl bg-unknown-soft px-5 py-4 text-unknown sm:px-7">
        <h2 id="not-checked">Not checked</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {report.limited && <li>Some paths may be missing.</li>}
          {[...new Set(report.gaps.map(gapText))].map((gap) => <li key={gap}>{gap}</li>)}
        </ul>
      </section>}
    </div>
  );
}
