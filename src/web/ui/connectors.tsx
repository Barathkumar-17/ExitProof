"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { serviceSchema, type Connector } from "../../core/connector";
import { ApiError } from "../client/api-client";
import { connectorClient, NotConnected, type ConnectorList } from "../client/connectors";
import { ConnectorPicture } from "./connector-picture";
import { ConnectorView, headlineFor, serviceName, stageLabels, stageOf } from "./connector-view";
import { HoldButton } from "./hold-button";
import { StatePage } from "./scene/state-page";

const client = connectorClient();
type Work = { kind: "draft" | "approve" | "scan"; service: string };
type Trouble = "missing" | { message: string };
const workWords = { draft: "Drafting", approve: "Approving", scan: "Reading" };
const said = (error: unknown) => error instanceof ApiError ? error.message : "Something went wrong. Try again.";

/** A version can be replaced during a scan, after some reads, so this never says that nothing was read. */
export const problemFor = (kind: Work["kind"], service: string, error: unknown) => error instanceof ApiError && error.code === "PLAN_CHANGED"
  ? `${serviceName(service)} changed since you opened it, so ${kind === "approve" ? "nothing was approved" : "no result was saved"}. Look at the latest version first.` : said(error);

/** "Google Drive" becomes google-drive. Null when it is not one service name. */
export function serviceFrom(typed: string): string | null {
  return serviceSchema.safeParse(typed.trim().toLowerCase().replace(/\s+/g, "-")).data ?? null;
}

export function ConnectorsUnavailable({ retry }: { retry?: ReactNode }) {
  return (
    <StatePage headline="Not connected yet" text="Adding services will be available once the connector API is connected. GitHub, Clerk and Asana exits are available.">
      {retry}<Link className="pill soft" href="/">Start an exit</Link>
    </StatePage>
  );
}

export function Connectors() {
  const [data, setData] = useState<ConnectorList>();
  const [trouble, setTrouble] = useState<Trouble>();
  const [work, setWork] = useState<Work>();
  const [problem, setProblem] = useState("");
  const [openId, setOpenId] = useState("");

  const load = useCallback(async () => {
    setTrouble(undefined);
    try { const list = await client.list(); setData(list); return list; }
    catch (error) { setTrouble(error instanceof NotConnected ? "missing" : { message: said(error) }); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // The address names the open connector, so Back and reload work.
  useEffect(() => {
    const follow = () => { setOpenId(location.hash.slice(1)); setProblem(""); };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  async function run(kind: Work["kind"], service: string, send: () => Promise<Connector>) {
    setWork({ kind, service });
    setProblem("");
    try {
      const saved = await send();
      setData((old) => old && { ...old, items: [saved, ...old.items.filter((item) => item.id !== saved.id)] });
      if (location.hash.slice(1) !== saved.id) location.hash = saved.id;
    } catch (error) {
      if (error instanceof NotConnected) setTrouble("missing");
      else if (!(error instanceof ApiError && error.code === "UNAUTHENTICATED")) {
        // The screen may be out of date, so show what is saved now.
        const now = (await load())?.items, same = now?.find((item) => item.id === openId) ?? now?.find((item) => item.service === service);
        if (openId && same && same.id !== openId) { history.replaceState(null, "", `#${same.id}`); setOpenId(same.id); }
        setProblem(problemFor(kind, service, error));
      }
    } finally { setWork(undefined); }
  }

  const retry = <button type="button" className="pill" onClick={() => void load()}>Try again</button>;
  if (trouble === "missing") return <ConnectorsUnavailable retry={retry} />;
  if (trouble) return <StatePage headline="Could not load your services" text={trouble.message}>{retry}</StatePage>;
  if (!data) return <StatePage busy headline="Looking for your services" />;
  return (
    <ConnectorsView data={data} open={data.items.find((item) => item.id === openId)} work={work} problem={problem}
      draft={(service) => void run("draft", service, () => client.draft(service))}
      act={(kind, connector) => void run(kind, connector.service, () => client.act(kind, connector))} />
  );
}

type ViewProps = {
  data: ConnectorList; open: Connector | undefined; work: Work | undefined; problem: string;
  draft: (service: string) => void; act: (kind: "approve" | "scan", connector: Connector) => void;
};

export function ConnectorsView({ data, open, work, problem, draft, act }: ViewProps) {
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const headline = work ? `${workWords[work.kind]} ${serviceName(work.service)}` : open ? headlineFor(open) : "What else do they use?";
  const shown = useRef(headline);
  useEffect(() => {
    if (shown.current !== headline) heading.current?.focus();
    shown.current = headline;
  }, [headline]);

  const stage = open && stageOf(open), simulated = open?.simulated ?? data.simulated;
  let text: ReactNode = "AI drafts how to read it. Fixed checks test the draft. You approve it.";
  if (work) text = work.kind === "draft" ? "AI is matching lists to fields. Then fixed checks run." : work.kind === "scan" ? "Reading only. Nothing is changed." : "Saving your decision.";
  else if (stage === "failed") text = "It cannot be approved or used.";
  else if (stage === "waiting") text = "This allows reading only. It never cuts anything.";
  else if (stage === "ready") text = "Scan to see who has an account and what they reach.";
  else if (stage === "partial") text = "Do not treat missing rows as no access.";
  else if (stage === "read") text = "Both lists were read to the end.";

  return (
    <div className="scene" aria-busy={!!work || undefined}>
      <div className="phases" />
      <div className="say">
        <h1 ref={heading} tabIndex={-1}>{headline}</h1>
        <p>{text}</p>
        {simulated && <p className="font-bold text-unknown">Simulated. No real service is read.</p>}
        {problem && <div className="problem" role="alert">{problem}</div>}
      </div>
      <ConnectorPicture mark={open ? serviceName(open.service).charAt(0) : work ? serviceName(work.service).charAt(0) : "?"}
        plugged={!!open?.approved && stage !== "failed"} working={!!work} />
      {open ? <ConnectorView key={open.id} connector={open} /> : <>
        <form className="relative z-[4] mt-7 flex w-full flex-wrap items-end justify-center gap-3" onSubmit={(event) => {
          event.preventDefault();
          const service = serviceFrom(typed);
          setWrong(!service);
          if (service) draft(service);
        }}>
          <label className="w-full max-w-sm">Service name
            <input value={typed} disabled={!!work} autoComplete="off" spellCheck={false} maxLength={60} aria-invalid={wrong || undefined} aria-describedby={wrong ? "wrong" : undefined}
              onChange={(event) => { setTyped(event.target.value); setWrong(false); }}
              className="mt-1 block h-[62px] w-full rounded-full border border-muted bg-surface px-6 text-center text-xl font-bold aria-invalid:border-3 aria-invalid:border-open" />
          </label>
          <button className="pill min-h-[62px]" disabled={!!work}>Draft it</button>
          {wrong && <p id="wrong" role="alert" className="w-full font-bold text-open">Type one service. Use letters, numbers and spaces, and start with a letter.</p>}
        </form>
        {data.items.length > 0 && <section aria-labelledby="saved" className="relative z-[4] mt-10 w-full max-w-[40rem] pb-8">
          <h2 id="saved">Your services</h2>
          <ul className="mt-3 space-y-2">{data.items.map((item) => (
            <li key={item.id}><a href={`#${item.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 rounded-3xl bg-surface px-6 py-3 text-left hover:bg-info-soft [overflow-wrap:anywhere]">
              <strong className="font-display text-xl">{serviceName(item.service)}</strong>
              <span className={{ failed: "text-open", waiting: "text-unknown", partial: "text-unknown", ready: "", read: "" }[stageOf(item)]}>{stageLabels[stageOf(item)]}</span>
            </a></li>
          ))}</ul>
        </section>}
      </>}
      {open && <div className="foot">
        {work ? <button type="button" className="pill" disabled>{headline}</button>
          : stage === "failed" ? <button type="button" className="pill" onClick={() => draft(open.service)}>Draft it again</button>
          : stage === "waiting" ? <div className="contents [&_.fill]:bg-work"><HoldButton key={open.id + open.hash} label="Hold to allow reading" onDone={() => act("approve", open)} /></div>
          : <button type="button" className={`pill ${open.result ? "soft" : ""}`} onClick={() => act("scan", open)}>{open.result ? "Scan again" : `Scan ${serviceName(open.service)}`}</button>}
        {!work && <a href="#" className="inline-flex min-h-11 items-center px-3 underline underline-offset-4">All services</a>}
      </div>}
    </div>
  );
}
