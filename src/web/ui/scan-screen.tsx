"use client";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { personRowSchema, scanSchema, scanSummarySchema, type PersonRow, type Scan } from "../../core/scan";
import { plural } from "../scene";
import { formatTime } from "../view";
import { ghostAccounts, ScanResults } from "./scan-results";
import { primaryButton, secondaryButton, textLink } from "./styles";

const roster = z.object({ roster: z.array(personRowSchema) });
const index = roster.extend({ scans: z.array(scanSummarySchema) });
const preview = roster.extend({ digest: z.string().length(64) });
const problem = z.object({ error: z.object({ message: z.string() }) });

async function request<T>(schema: z.ZodType<T>, body?: unknown, id?: string): Promise<T> {
  const path = "/api/scans" + (id ? "/" + encodeURIComponent(id) : "");
  const response = await fetch(path, {
    cache: "no-store",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  if (response.status === 401) window.location.assign("/sign-in");
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(problem.safeParse(json).data?.error.message ?? "Request failed. Try again.");
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new Error("Unexpected response. Reload the page.");
  return parsed.data;
}

export function RosterTable({ people, caption }: { people: PersonRow[]; caption: string }) {
  const [page, setPage] = useState(0);
  const start = page * 20;
  return (
    <div>
      <table className="w-full table-fixed text-left text-base [overflow-wrap:anywhere]">
        <caption className="pb-2 text-left font-bold">{caption} ({people.length})</caption>
        <thead>
          <tr>{["Name", "GitHub", "Clerk", "Asana"].map(name => <th key={name} scope="col" className="pb-1 font-normal text-muted">{name}</th>)}</tr>
        </thead>
        <tbody>
          {people.slice(start, start + 20).map((person, i) => (
            <tr key={i} className="border-t border-line">
              {[person.name, person.github, person.clerk, person.asana].map((value, n) => <td key={n} className="py-2 pr-2 align-top">{value || "None"}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {people.length > 20 && <div className="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" className={secondaryButton} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <span role="status">{start + 1}–{Math.min(start + 20, people.length)}</span>
        <button type="button" className={secondaryButton} disabled={start + 20 >= people.length} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </div>
  );
}

const header = "name,github,clerk,asana";
const template = `data:text/csv;charset=utf-8,${encodeURIComponent(`${header}\nSample Person,sample-github,user_sample,1234567890\n`)}`;
type Draft = z.infer<typeof preview>;
type ImportProps = { busy: boolean; csv: string; draft?: Draft; error: string; edit: (csv: string) => void; fail: (message: string) => void; check: (csv: string) => void; save: (draft: Draft) => void };

/** Choose a file, look at what was read, then use it. */
function TeamImport({ busy, csv, draft, error, edit, fail, check, save }: ImportProps) {
  async function read(file: File) {
    edit("");
    if (file.size > 2000000) return fail("That file is too big. Keep it under 500,000 characters.");
    const next = await file.text();
    if (next.length > 500000) return fail("That file is too big. Keep it under 500,000 characters.");
    edit(next);
    check(next);
  }
  return (
    <div className="space-y-4">
      <p>List everyone who should have access. Give each person a name and at least one of these: GitHub username, Clerk user ID, Asana user ID.</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className={`${secondaryButton} cursor-pointer has-[:disabled]:opacity-60 has-[:focus-visible]:outline-4 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-[#2f4fe0]`}>
          Choose a CSV file
          <input type="file" accept=".csv,text/csv" disabled={busy} className="sr-only" onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void read(file).catch(() => fail("That file could not be read. Choose it again."));
          }} />
        </label>
        <a className={`${textLink} inline-flex min-h-11 items-center`} href={template} download="team.csv">Download a template</a>
      </div>
      {error && <p role="alert" className="font-bold text-open">{error}</p>}
      <details>
        <summary className="min-h-11 py-2.5">Or paste it</summary>
        <label className="block">The first line must be <code className="break-all font-bold">{header}</code>
          <textarea value={csv} rows={5} disabled={busy} spellCheck={false} onChange={event => edit(event.target.value)}
            className="mt-2 block w-full rounded-2xl border border-muted p-3 font-mono text-base" />
        </label>
        <button type="button" disabled={busy || !csv.trim()} className={`${secondaryButton} mt-3`} onClick={() => check(csv)}>Check the list</button>
      </details>
      {draft && <div className="space-y-4 border-t-2 border-line pt-4">
        <RosterTable key={draft.digest} people={draft.roster} caption="New team list" />
        <p>This replaces the whole list. Old scans stay as they were.</p>
        <button type="button" className={primaryButton} disabled={busy} onClick={() => save(draft)}>Use this list</button>
      </div>}
    </div>
  );
}

/** The answer, said from the saved scan only. */
function words(people: number, scan: Scan | undefined, outdated: boolean): { headline: string; text: string } {
  if (!people) return { headline: "Who is on your team?", text: "Add your team list. Then ExitProof can spot everyone else who still has access." };
  if (scan && outdated) return { headline: "Your team changed", text: "Scan again to see who still has access." };
  if (!scan) return { headline: "Who still has access?", text: "Look for accounts in GitHub, Clerk and Asana that aren’t on your team. It only reads." };
  const ghosts = ghostAccounts(scan.findings).length, checked = `Checked ${formatTime(scan.createdAt)}.`;
  if (!ghosts) return { headline: scan.gaps ? "No ghosts in what was checked" : "No ghosts found", text: `${scan.gaps ? "Some places couldn’t be checked. " : ""}${checked}` };
  return { headline: `${plural(ghosts, "ghost")} still ${ghosts === 1 ? "has" : "have"} access`, text: `${ghosts === 1 ? "This account isn’t" : "These accounts aren’t"} on your team list. ${checked}` };
}

export function ScanScreen() {
  const [data, setData] = useState<z.infer<typeof index>>();
  const [scan, setScan] = useState<Scan>();
  const [csv, setCsv] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState("Loading the last scan.");
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const [outdated, setOutdated] = useState(false);
  const [revision, setRevision] = useState(0);

  async function run(label: string, work: () => Promise<void>, fail = setError) {
    setBusy(label);
    setError("");
    setListError("");
    try { await work(); }
    catch (reason) { fail(reason instanceof Error ? reason.message : "Could not finish. Try again."); }
    finally { setBusy(""); }
  }

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const result = await request(index);
        const latest = result.scans[0];
        const saved = latest ? await request(scanSchema, undefined, latest.id) : undefined;
        if (current) { setData(result); setScan(saved); }
      } catch (reason) {
        if (current) setError(reason instanceof Error ? reason.message : "Could not load scans.");
      } finally { if (current) setBusy(""); }
    }
    void load();
    return () => { current = false; };
  }, []);

  function edit(next: string) { setCsv(next); setDraft(undefined); setListError(""); }
  const check = (next: string) => void run("Checking the list.", async () => setDraft(await request(preview, { action: "preview", csv: next })), setListError);
  const save = (next: Draft) => void run("Saving the list.", async () => {
    const imported = await request(roster, { action: "import", csv, digest: next.digest });
    setData((previous) => previous && { ...previous, ...imported });
    setRevision((n) => n + 1);
    edit("");
    setOutdated(true);
    // The answer and the next step are at the top.
    heading.current?.focus();
  }, setListError);
  const scanNow = () => void run("Reading GitHub, Clerk and Asana. Nothing changes.", async () => {
    const latest = await request(scanSchema, { action: "scan" });
    setScan(latest);
    setData((previous) => previous && { ...previous, scans: [latest, ...previous.scans] });
    setOutdated(false);
  });

  const people = data?.roster.length ?? 0;
  const { headline, text } = data ? words(people, scan, outdated) : { headline: "Who still has access?", text: "" };
  const older = !!scan && scan.id !== data?.scans[0]?.id, compared = scan?.previousId && !outdated;
  const count = (change: string) => scan?.findings.filter((f) => f.change === change).length ?? 0;
  const news = [`${count("new")} new`, `${count("changed")} changed`, `${scan?.resolved.length ?? 0} no longer listed`].filter((part) => !part.startsWith("0 "));
  const team = <TeamImport busy={!!busy} csv={csv} draft={draft} error={listError} edit={edit} fail={setListError} check={check} save={save} />;
  return (
    <div className="mx-auto max-w-5xl">
      <header className="text-center">
        <h1 ref={heading} tabIndex={-1}>{headline}</h1>
        <p role="status" className="mx-auto mt-3 min-h-7 max-w-2xl text-lg">{busy || text}</p>
        {!busy && compared && <p className="text-lg">{news.length ? `Since the scan before: ${news.join(", ")}.` : count("unconfirmed") ? "Not everything from the scan before could be checked." : "No changes since the scan before."}</p>}
      </header>
      {error && <div role="alert" className="mx-auto mt-5 max-w-2xl rounded-3xl bg-surface p-5 text-center text-open">
        <p className="font-bold">{error}</p>
        {!data && <button type="button" className={`${secondaryButton} mt-3`} onClick={() => window.location.reload()}>Reload</button>}
      </div>}
      {data && people === 0 && <section aria-label="Team list" className="mx-auto mt-8 max-w-2xl rounded-4xl bg-surface p-6 sm:p-8">{team}</section>}
      {data && people > 0 && <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
        <button type="button" className={scan && !outdated ? secondaryButton : primaryButton} disabled={!!busy} onClick={scanNow}>{scan ? "Scan again" : "Scan now"}</button>
        {data.scans.length > 1 && <label className="flex min-w-0 max-w-full flex-wrap items-center justify-center gap-x-2">Scan
          <select className="min-h-11 max-w-full rounded-full bg-surface px-4" value={scan?.id} disabled={!!busy} onChange={event => {
            const id = event.target.value;
            void run("Opening the scan.", async () => setScan(await request(scanSchema, undefined, id)));
          }}>
            {data.scans.map((summary, i) => <option key={summary.id} value={summary.id}>{i === 0 ? "Latest: " : ""}{formatTime(summary.createdAt)}</option>)}
          </select>
        </label>}
      </div>}
      {scan && <div className="mt-6"><ScanResults key={scan.id} scan={scan} historical={outdated || older} /></div>}
      {data && people > 0 && <details className={`mx-auto ${scan ? "mt-4" : "mt-8"} rounded-3xl bg-surface px-5 sm:px-7`}>
        <summary className="min-h-14 py-3.5"><h2 className="ml-1 inline text-xl">Your team list ({people})</h2></summary>
        <div className="space-y-6 pb-6">
          <RosterTable key={revision} people={data.roster} caption="On your team" />
          <section aria-labelledby="replace-list"><h3 id="replace-list" className="mb-2">Change the list</h3>{team}</section>
        </div>
      </details>}
    </div>
  );
}
