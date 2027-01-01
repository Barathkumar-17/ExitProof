"use client";
import { useEffect, useState } from "react";
import { z } from "zod";
import { monitorViewSchema, scheduleSchema, type MonitorView } from "../../core/monitor";
import { formatTime } from "../view";
import { panel, secondaryButton, textLink } from "./styles";

type Schedule = z.infer<typeof scheduleSchema>;
const failure = z.object({ error: z.object({ message: z.string() }) });

async function request(schedule?: Schedule, signal?: AbortSignal) {
  const response = await fetch("/api/monitoring", {
    cache: "no-store", signal,
    ...(schedule && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(scheduleSchema.parse(schedule)) }),
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    const parsed = failure.safeParse(body);
    return { error: parsed.success ? parsed.data.error.message : "Monitoring is unavailable." };
  }
  return { view: monitorViewSchema.parse(body) };
}

export function Monitoring() {
  const [view, setView] = useState<MonitorView>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load(schedule?: Schedule, signal?: AbortSignal) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request(schedule, signal);
      if (signal?.aborted) return;
      if (result.view) {
        setView(result.view);
        if (schedule) setNotice("Schedule saved.");
      } else setError(result.error);
    } catch {
      if (!signal?.aborted) setError("Could not confirm monitoring settings. Refresh to check their current state.");
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(undefined, controller.signal);
    return () => controller.abort();
  }, []);

  const loaded = !!view;
  useEffect(() => {
    if (loaded && location.hash) document.getElementById(location.hash.slice(1))?.focus();
  }, [loaded]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <button className={secondaryButton} disabled={busy} onClick={() => void load()}>Refresh</button>
        <p role="status">{busy ? "Loading monitoring settings…" : notice}</p>
      </div>
      {error && <p role="alert">{error}</p>}
      {view && <MonitorList view={view} busy={busy} save={load} />}
    </div>
  );
}

export function MonitorList({ view, busy, save }: { view: MonitorView; busy: boolean; save: (schedule: Schedule) => void }) {
  return (
    <>
      <p>Daily call budget: <strong>{view.used} of {view.budget} used</strong></p>
      {!view.enabled && <p className="rounded-lg bg-info-soft p-4">Monitoring is disabled. Scheduled checks will not run.</p>}
      {!view.items.length && <p>No finished cases with closed items to monitor yet.</p>}
      {view.items.map(({ caseId, leaver, last, next, alerts, paused, minutes }) => (
        <section key={caseId} id={`case-${caseId}`} tabIndex={-1} aria-labelledby={`name-${caseId}`} className={`${panel} space-y-4 p-5 [overflow-wrap:anywhere]`}>
          <h2 id={`name-${caseId}`}><a href={`/cases/${caseId}`} className={textLink}>{leaver}</a></h2>
          <p>Last check: {formatTime(last)} · Next check: {!view.enabled ? "Disabled" : paused ? "Paused" : formatTime(next)}</p>
          {alerts.length > 0 && <ul className="space-y-2">
            {alerts.map(({ itemId, label, status, time }) => (
              <li key={itemId} className={`rounded-lg p-3 ${status === "returned" ? "bg-open-soft text-open" : "bg-unknown-soft text-unknown"}`}>
                <strong>{status === "returned" ? "Access returned" : "Unknown — check failed"}</strong> · {label} · {formatTime(time)}
              </li>
            ))}
          </ul>}
          {alerts.some(alert => alert.status === "returned") &&
            <a href={`/cases/new?from=${caseId}`} className={textLink}>Start a new case for review and approval</a>}
          <form onSubmit={event => {
            event.preventDefault();
            save({ caseId, paused, minutes: Number(new FormData(event.currentTarget).get("minutes")) });
          }}>
            <fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
              <legend className="sr-only">Schedule for {leaver}</legend>
              <label>Interval in minutes (15–43,200)
                <input key={minutes} type="number" required name="minutes" min={15} max={43200} defaultValue={minutes}
                  className="mt-1 block min-h-11 w-32 rounded-lg border border-muted px-3" />
              </label>
              <button className={secondaryButton}>Save interval</button>
              <button className={secondaryButton} type="button" onClick={() => save({ caseId, minutes, paused: !paused })}>
                {paused ? "Resume" : "Pause"}
              </button>
            </fieldset>
          </form>
        </section>
      ))}
    </>
  );
}
