"use client";

import { useId, useMemo, useState } from "react";
import type { PathNode, PathEdge, PathReport } from "../../core/paths";
import { formatTime } from "../view";
import { panel, primaryButton, rows, secondaryButton, textLink } from "./styles";

const kinds = {
  person: "Person", account: "Account", membership: "Membership", credential: "Credential",
  repository: "Repository", project: "Project", app: "App", work: "Work item",
};
const pageSize = 8;
const field = "mt-1 block w-full min-h-11 rounded-lg border border-muted bg-surface px-3 font-normal";
type Trace = { number: number; survives: boolean; nodes: PathNode[]; edges: PathEdge[] };

function indexReport(report: PathReport): Trace[] {
  const nodes = new Map(report.nodes.map(node => [node.id, node]));
  const edges = new Map(report.edges.map(edge => [edge.id, edge]));
  return report.paths.map((path, i) => ({
    number: i + 1,
    survives: path.survives,
    nodes: path.nodes.map(id => nodes.get(id)!),
    edges: path.edges.map(id => edges.get(id)!),
  }));
}

export function matchingPaths(paths: Trace[], text: string, kind: string, route: string) {
  const query = text.trim().toLowerCase();
  return paths.filter(path =>
    (route === "all" || (route === "bypass") === path.survives) &&
    (!kind || path.nodes.some(node => node.kind === kind)) &&
    (!query || path.nodes.some(node => node.label.toLowerCase().includes(query)) ||
      path.edges.some(edge => edge.source.toLowerCase().includes(query))));
}

function Effect({ trace }: { trace: Trace }) {
  return trace.survives
    ? <span className="rounded-md bg-open-soft px-2 py-1 font-semibold text-open">Bypasses account</span>
    : <span className="font-medium text-muted">Uses account</span>;
}

type ViewProps = { paths: Trace[]; selected: Trace; select: (number: number) => void };

function Diagram({ paths, selected, select }: ViewProps) {
  return (
    <ul className="space-y-3">
      {paths.map(path => {
        const active = path === selected;
        return (
          <li key={path.number}>
            <button type="button" aria-pressed={active} onClick={() => select(path.number)}
              className={`w-full rounded-xl border-2 p-4 text-left ${active ? "border-action bg-info-soft" : "border-line bg-surface hover:border-muted"}`}>
              <span className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold">Path {path.number}{active ? " · Selected" : ""}</span>
                <Effect trace={path} />
              </span>
              <span className="mt-4 flex flex-col items-stretch sm:flex-row sm:flex-wrap sm:items-center sm:gap-y-2">
                {path.nodes.map((node, i) => (
                  <span key={i} className="flex min-w-0 flex-col items-center sm:max-w-full sm:flex-row">
                    {i > 0 && <span aria-hidden="true" className="px-1 text-lg text-action"><span className="sm:hidden">↓</span><span className="hidden sm:inline">→</span></span>}
                    <span className={`w-full min-w-0 rounded-lg border px-3 py-2 sm:w-auto ${active && node.kind === "credential" ? "border-open bg-open-soft" : "border-muted bg-surface"}`}>
                      <span className="block text-xs text-muted">{kinds[node.kind]}</span>
                      <span className="block text-sm font-semibold">{node.label}</span>
                    </span>
                  </span>
                ))}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function PathTable({ paths, selected, select }: ViewProps) {
  return (
    <div className={panel}>
      <table className="w-full table-fixed text-left text-sm">
        <caption className="sr-only">Access paths. Select a path to inspect its evidence below.</caption>
        <thead className="border-b border-line">
          <tr><th scope="col" className="w-20 p-2">Path</th><th scope="col" className="p-2">Steps in order</th>
            <th scope="col" className="w-1/3 p-2">After account removal</th></tr>
        </thead>
        <tbody className={rows}>
          {paths.map(path => (
            <tr key={path.number} className={path === selected ? "bg-info-soft" : ""}>
              <th scope="row" className="p-2 align-top">
                <button type="button" aria-pressed={path === selected} className={`${textLink} min-h-11`}
                  onClick={() => select(path.number)}>Path {path.number}</button>
              </th>
              <td className="p-2">
                <ol className="list-inside list-decimal space-y-1">
                  {path.nodes.map((node, i) => <li key={i}>{kinds[node.kind]} · {node.label}</li>)}
                </ol>
              </td>
              <td className="p-2 align-top">{path.survives ? "May remain" : "Depends on account"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Details({ trace, id }: { trace: Trace; id: string }) {
  return (
    <section id={id} tabIndex={-1} className={`${panel} min-w-0 p-4 lg:sticky lg:top-6`} aria-label="Path evidence">
      <h2>Path {trace.number} evidence</h2>
      <p className="mt-2 text-sm">{trace.survives
        ? "Removing the account alone may leave this path open. Check the credential and its owner."
        : "This path depends on an account. A fresh read is needed to confirm closure."}</p>
      <ol className={`${rows} mt-3`}>
        {trace.edges.map((edge, i) => (
          <li key={edge.id} className="py-3">
            <h3>{trace.nodes[i]?.label} to {trace.nodes[i + 1]?.label}</h3>
            <p className="mt-1 text-sm">{edge.evidence}</p>
            <p className="mt-2 text-sm text-muted">{edge.source} · {edge.confidence}</p>
            <time dateTime={edge.time} className="text-sm text-muted">{formatTime(edge.time)}</time>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function PathExplorer({ report }: { report: PathReport }) {
  const evidenceId = useId();
  const traces = useMemo(() => indexReport(report), [report]);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [route, setRoute] = useState("all");
  const [table, setTable] = useState(false);
  const [start, setStart] = useState(0);
  const [choice, setChoice] = useState(0);
  const matches = matchingPaths(traces, query, kind, route);
  const offset = start >= matches.length ? 0 : start;
  const paths = matches.slice(offset, offset + pageSize);
  const selected = paths.find(p => p.number === choice) ?? paths[0];
  function showPage(index: number) { setStart(index); setChoice(0); }
  const View = table ? PathTable : Diagram;
  return (
    <div className="mt-6 min-w-0 space-y-5 [overflow-wrap:anywhere]">
      {(report.limited || report.gaps.length > 0) && <section className="rounded-xl bg-unknown-soft p-4 text-unknown">
        <h2>Not checked</h2>
        {report.limited && <p>The traversal limit was reached. Some paths may be missing.</p>}
        <ul className="list-inside list-disc">{report.gaps.map((gap, i) => <li key={i}>{gap}</li>)}</ul>
      </section>}
      <div className={`${panel} grid items-end gap-4 p-4 md:grid-cols-3`}>
        <label className="min-w-0 font-medium">Search paths
          <input type="search" placeholder="Person, resource or source" className={field} value={query}
            onChange={e => { setQuery(e.target.value); showPage(0); }} />
        </label>
        <label className="min-w-0 font-medium">Includes
          <select className={field} value={kind} onChange={e => { setKind(e.target.value); showPage(0); }}>
            <option value="">All node types</option>
            {Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="min-w-0 font-medium">Account dependency
          <select className={field} value={route} onChange={e => { setRoute(e.target.value); showPage(0); }}>
            <option value="all">All paths</option><option value="bypass">Bypasses account</option><option value="uses">Uses account</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status">{matches.length} of {traces.length} paths · {matches.filter(path => path.survives).length} bypass account removal
          {selected && <span className="block text-sm text-muted">Showing evidence for path {selected.number}</span>}</p>
        <div className="flex gap-2" role="group" aria-label="Path view">
          <button type="button" className={table ? secondaryButton : primaryButton} aria-pressed={!table} onClick={() => setTable(false)}>Graph</button>
          <button type="button" className={table ? primaryButton : secondaryButton} aria-pressed={table} onClick={() => setTable(true)}>Table</button>
        </div>
      </div>
      {selected ? <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          <a className={textLink} href={`#${evidenceId}`}>Jump to evidence for path {selected.number}</a>
          <View paths={paths} selected={selected} select={setChoice} />
          {matches.length > pageSize && <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={secondaryButton} disabled={!offset} onClick={() => showPage(offset - pageSize)}>Previous</button>
            <span>{offset + 1}–{offset + paths.length} of {matches.length}</span>
            <button type="button" className={secondaryButton} disabled={offset + pageSize >= matches.length} onClick={() => showPage(offset + pageSize)}>Next</button>
          </div>}
        </div>
        <Details trace={selected} id={evidenceId} />
      </div> : <p>{traces.length ? "No matching paths. Try changing the filters." : "No paths could be traced from this evidence. This does not prove access is closed."}</p>}
    </div>
  );
}
