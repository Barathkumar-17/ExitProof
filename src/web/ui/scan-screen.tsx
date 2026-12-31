"use client";
import { useEffect, useState } from "react";
import { z } from "zod";
import { personRowSchema, scanSchema, scanSummarySchema, type PersonRow, type Scan } from "../../core/scan";
import { formatTime } from "../view";
import { ScanResults } from "./scan-results";
import { panel, primaryButton, secondaryButton } from "./styles";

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
      <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
        <caption className="py-2 text-left font-semibold">{caption} ({people.length})</caption>
        <thead>
          <tr>{["Name", "GitHub", "Clerk", "Asana"].map(name => <th key={name} scope="col">{name}</th>)}</tr>
        </thead>
        <tbody>
          {people.slice(start, start + 20).map((person, i) => (
            <tr key={i} className="border-t border-line">
              {[person.name, person.github, person.clerk, person.asana].map((value, n) => <td key={n} className="py-2 pr-2 align-top">{value || "—"}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {people.length > 20 && <div className="flex flex-wrap items-center gap-3">
        <button className={secondaryButton} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <span role="status">{start + 1}–{Math.min(start + 20, people.length)}</span>
        <button className={secondaryButton} disabled={start + 20 >= people.length} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </div>
  );
}

export function ScanScreen() {
  const [data, setData] = useState<z.infer<typeof index>>();
  const [scan, setScan] = useState<Scan>();
  const [csv, setCsv] = useState("");
  const [draft, setDraft] = useState<z.infer<typeof preview>>();
  const [busy, setBusy] = useState("Loading scans…");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [outdated, setOutdated] = useState(false);
  const [revision, setRevision] = useState(0);

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    setError("");
    setNotice("");
    try { await work(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not finish. Try again."); }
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

  function edit(next: string) { setCsv(next); setDraft(undefined); setError(""); setNotice(""); }
  function scanNow() {
    void run("Reading access across services…", async () => {
      const latest = await request(scanSchema, { action: "scan" });
      setScan(latest);
      setData(previous => previous && { ...previous, scans: [latest, ...previous.scans] });
      setOutdated(false);
      setNotice(`Scan saved with ${latest.count} findings and ${latest.gaps} coverage gaps.`);
    });
  }

  return (
    <div className="mt-6 space-y-6">
      {data && <>
        <details className={`${panel} min-w-0 p-4 sm:p-6`} open={data.roster.length === 0 || undefined}>
          <summary className="font-semibold">Manage current people ({data.roster.length})</summary>
          <div className="mt-4 space-y-4">
            {data.roster.length > 0 && <RosterTable key={revision} people={data.roster} caption="Current roster" />}
            <p>Import everyone currently authorized. Include a name and at least one account ID per person.
              Use the header <code className="break-all">name,github,clerk,asana</code>. Up to 5,000 rows and 500,000 characters.</p>
            <label className="block font-medium">
              Choose a CSV file
              <input type="file" accept=".csv,text/csv" disabled={!!busy} className="mt-2 block min-h-11 w-full text-sm file:mr-3 file:rounded-lg file:bg-info-soft file:px-3 file:py-2"
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  edit("");
                  void run("Reading CSV…", async () => {
                    if (file.size > 2000000) throw new Error("Choose a smaller CSV file.");
                    const next = await file.text();
                    if (next.length > 500000) throw new Error("The CSV exceeds 500,000 characters.");
                    edit(next);
                  });
                }} />
            </label>
            <label className="block font-medium">
              Review or paste CSV
              <textarea value={csv} rows={5} disabled={!!busy} onChange={event => edit(event.target.value)}
                className="mt-2 block w-full rounded-lg border border-muted p-3 font-mono text-sm" />
            </label>
            <button disabled={!!busy || !csv.trim()} className={secondaryButton} onClick={() => void run("Checking the roster…", async () => {
              setDraft(undefined);
              setDraft(await request(preview, { action: "preview", csv }));
              setNotice("Preview ready. Review the account IDs before replacing the roster.");
            })}>Preview roster</button>
            {draft && <>
              <RosterTable key={draft.digest} people={draft.roster} caption="Proposed roster" />
              <p>This replaces the entire roster. Saved scans retain their original evidence.</p>
              <button className={secondaryButton} disabled={!!busy} onClick={() => void run("Saving roster…", async () => {
                const imported = await request(roster, { action: "import", csv, digest: draft.digest });
                setData({ ...data, ...imported });
                setRevision(previous => previous + 1);
                edit("");
                setOutdated(true);
                setNotice("Roster updated. Run a new scan to use it.");
              })}>Replace roster with these {draft.roster.length} people</button>
            </>}
          </div>
        </details>
        <div className="flex flex-wrap items-end gap-4">
          <button className={primaryButton} disabled={!!busy || !data.roster.length} onClick={scanNow}>Run read-only scan</button>
          {data.scans.length > 0 && <label className="min-w-0 font-medium">
            Saved scans
            <select className="mt-1 block min-h-11 w-full max-w-full rounded-lg border border-muted bg-surface px-3"
              value={scan?.id} disabled={!!busy} onChange={event => {
                const id = event.target.value;
                void run("Opening scan…", async () => setScan(await request(scanSchema, undefined, id)));
              }}>
              {data.scans.map((summary, i) => <option key={summary.id} value={summary.id}>
                #{data.scans.length - i} · {formatTime(summary.createdAt)} · {summary.count} findings
              </option>)}
            </select>
          </label>}
        </div>
      </>}
      <div role="status">{busy || notice}</div>
      {error && <div role="alert" className="rounded-lg bg-open-soft p-4 text-open">
        <p>{error}</p>
        <button className={`${secondaryButton} mt-3`} onClick={() => window.location.reload()}>Reload scans</button>
      </div>}
      {data && !scan && <p>{data.roster.length ? "No scans yet. Run your first scan to establish a baseline." : "Import your roster to enable scans."}</p>}
      {scan && <ScanResults key={scan.id} scan={scan} historical={outdated || scan.id !== data?.scans[0]?.id} />}
    </div>
  );
}
