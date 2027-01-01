"use client";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import type { Pose, Row } from "../../scene";
import { faceBeside, faceFor } from "./faces";
import { DoorLeaf, Doorway, Leaver, Successor, type Mood } from "./figures";
import { player } from "../sound/sound";
import { Strings, type Line } from "./strings";
import { useSound } from "../sound/use-sound";

type Look = { colour: string; socket: string; rim?: string; text: string; dashed?: boolean };
const ink = "#2B1730", red = "#E8452C", amber = "#F0A400", blue = "#2F4FE0", green = "#1B7A43", clear = "transparent";
const open: Look = { colour: red, socket: red, text: "text-ink" }, work: Look = { colour: blue, socket: blue, text: "text-work font-bold" };
const unsure: Look = { colour: amber, socket: amber, text: "text-unknown font-bold", dashed: true };
const gone: Look = { colour: red, socket: clear, text: "text-ink" }, closed: Look = { colour: green, socket: green, rim: green, text: "text-closed font-bold" };
const looks: Record<Pose, Look> = {
  open, work, ask: { ...unsure, text: "text-ink" }, kept: { ...unsure, text: "text-ink" }, blocked: unsure,
  cutting: { ...open, text: "text-open font-bold" }, moving: work, looking: unsure, waiting: unsure, stuck: unsure, failed: { ...open, text: "text-open font-bold" },
  cut: gone, moved: { ...work, text: "text-ink" }, reading: gone, closed, still_open: { ...open, text: "text-open font-bold" }, unknown: unsure,
};
const handedOver: Pose[] = ["moved", "reading", "closed"], parted: Pose[] = ["cut", "reading", "closed"];

export type StageRow = Row & { action?: { label: string; run: () => void } };
export type StageProps = {
  headline: string; subline?: ReactNode; alert?: ReactNode; headingRef?: Ref<HTMLHeadingElement>;
  rows: StageRow[]; label: string;
  /** null draws an empty doorway. */
  leaver: string | null; successor: string | null;
  door: number; proven?: boolean; mood?: Mood;
  /** Everything was proven closed while this page was watching, so show them leave. */
  leaving?: boolean;
  holding?: boolean; arriving?: boolean; searching?: boolean; halted?: boolean;
  /** Keeps the page still while work runs. */
  steady?: boolean; /** Words change too fast to read out. */ quiet?: boolean; running?: boolean; busy?: boolean; intro?: boolean;
  onChoose?: (id: string, cut: boolean) => void;
  top?: ReactNode; /** Between the words and the picture. */ children?: ReactNode; footer?: ReactNode; note?: ReactNode;
};

/** Left and right of the door, in reading order. Work sits at the bottom, beside the next person. */
function place(rows: StageRow[]) {
  const ways = rows.filter((r) => !r.work), tasks = rows.filter((r) => r.work), left = Math.ceil(ways.length / 2), slots = { l: 0, r: 0 };
  return rows.map((row, order) => {
    const n = row.work ? tasks.indexOf(row) : ways.indexOf(row), side: "l" | "r" = (row.work ? n % 2 === 0 : n < left) ? "l" : "r";
    const beside = side === "l" ? left : ways.length - left, span = 12 / (beside || 1), top = side === "l" ? n : n - left;
    const line = row.work ? "13" : ways.length === 1 ? "1 / 13" : `${Math.round(top * span) + 1} / ${Math.round((top + 1) * span) + 1}`;
    return { row, order, side, slot: slots[side]++, line };
  });
}

export function Stage(props: StageProps) {
  const { headline, rows, leaver, successor, door, proven = false, mood = "calm", leaving = false, holding = false, onChoose } = props;
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), eyes = useRef<SVGGElement>(null), words = useRef<HTMLDivElement>(null);
  const strings = useRef<Strings | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const placed = place(rows);
  const cuts = rows.filter((r) => !r.work && parted.includes(r.pose)).length, moves = rows.filter((r) => r.work && handedOver.includes(r.pose)).length;
  const lines: Line[] = placed.map(({ row, order, side, slot }) => {
    const look = looks[row.pose];
    return {
      id: row.id, order, side, slot, total: Math.max(1, rows.length), delay: Math.round(order * 6.6),
      from: row.work && handedOver.includes(row.pose) ? "successor" : "leaver",
      colour: row.work && row.pose === "reading" ? blue : look.colour, dashed: Boolean(look.dashed), thick: row.count > 1,
      cut: !row.work && parted.includes(row.pose),
      tool: row.pose === "cutting" ? "scissors" : row.pose === "looking" ? "lens" : null,
      reading: row.pose === "reading", moving: row.pose === "moving",
      tense: holding && row.pose === "open", focus: focus === null ? 0 : focus === row.id ? 1 : -1,
    };
  });
  const drawn = JSON.stringify(lines), searching = Boolean(props.searching);

  useEffect(() => {
    if (!root.current || !canvas.current) return;
    const made = new Strings(canvas.current, root.current, () => eyes.current, { touch: (order, force) => player.play((i) => i.touch(order, force)), snip: (order) => player.play((i) => i.snip(order)) });
    strings.current = made;
    return () => { made.stop(); strings.current = null; };
  }, []);
  useEffect(() => { strings.current?.show(JSON.parse(drawn) as Line[]); }, [drawn]);
  useEffect(() => { if (strings.current) { strings.current.held = holding; strings.current.roaming = searching; strings.current.wake(); } }, [holding, searching]);
  useLayoutEffect(() => strings.current?.relayout());
  // The old key pulls the door open again on the first page.
  useEffect(() => { if (props.intro && door > 0 && door < 1) strings.current?.pluck(9); }, [props.intro, door]);

  useSound({ rows, lines, holding, leaving: leaving && proven, proven, halted: Boolean(props.halted), searching, door });

  const said = useRef(headline);
  useEffect(() => {
    if (said.current !== headline && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      words.current?.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,.9,.3,1)" });
    }
    said.current = headline;
  }, [headline]);

  const last = [...placed].reverse().find(({ row }) => !row.work && parted.includes(row.pose));
  const states = { proven, leaving: leaving && proven, holding, arriving: props.arriving, halted: props.halted, steady: props.steady, running: props.running, intro: props.intro, unsure: rows.some((r) => r.pose === "looking") && door > 0 };
  return (
    <div ref={root} className={["scene", ...Object.entries(states).filter(([, on]) => on).map(([name]) => `is-${name}`)].join(" ")} aria-busy={props.busy || undefined}>
      {props.top}
      <div className="say" ref={words}>
        <div aria-live={props.quiet ? "off" : "polite"}>
        <h1 ref={props.headingRef} tabIndex={-1}>{headline}</h1>
        {props.subline && <p>{props.subline}</p>}
        </div>
        {props.alert}
      </div>
      {props.children}
      <div className="stage">
        <div className="door" data-plug="door">
          <Doorway />
          {leaver !== null && (!proven || leaving) && (
            <div key={cuts && !proven ? `cut-${cuts}` : "still"} className={`who ${cuts && !proven ? "flinch" : ""}`} style={{ "--push": last?.side === "r" ? -1 : 1 } as CSSProperties}><Leaver face={faceFor(leaver)} mood={mood} eyes={eyes} /></div>
          )}
          <DoorLeaf closed={door} proven={proven} />
        </div>
        <ul className="rows" aria-label={props.label}>
          {placed.map(({ row, side, line, order }) => {
            const look = looks[row.pose], numbered = Boolean(row.mark) && !look.dashed;
            return (
              <li key={row.id} className={`row ${side} ${row.work ? "work" : ""}`} onMouseEnter={() => setFocus(row.id)} onMouseLeave={() => setFocus(null)} onFocus={() => setFocus(row.id)} onBlur={() => setFocus(null)}
                style={{ gridColumn: side === "l" ? 1 : 3, gridRow: line, "--wait": `${(order * 0.11 + 0.16).toFixed(2)}s` } as CSSProperties}>
                <span className={`socket ${row.pose === "closed" ? "done" : ""}`} data-socket={row.id} aria-hidden="true"
                  style={{ background: numbered ? "#FFFFFF" : row.work && row.pose === "reading" ? blue : look.socket, borderColor: numbered ? look.colour : look.rim ?? ink }}>
                  {row.pose === "closed" ? <svg viewBox="0 0 22 22" aria-hidden="true"><path d="M4 11.5L9 16.5L18 5.5" fill="none" stroke="#FFFFFF" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" /></svg> : row.mark}
                </span>
                <div className={`about ${row.choice !== undefined && onChoose ? "choosing" : ""}`}>
                  <p className="name" title={row.name}>{row.name}</p>
                  <p className={look.text}>{row.note}</p>
                  {row.caution && <p className="font-bold text-unknown">{row.caution}</p>}
                  {(row.action || (row.choice !== undefined && onChoose)) && <div className="decide">
                    {row.choice !== undefined && onChoose && <KeepOrCut name={row.name} choice={row.choice} choose={(cut) => onChoose(row.id, cut)} />}
                    {row.action && <button type="button" className="pick" onClick={row.action.run} aria-label={`${row.action.label}: ${row.name}`}>{row.action.label}</button>}
                  </div>}
                </div>
              </li>
            );
          })}
        </ul>
        {successor !== null && (
          <div key={`moved-${moves}`} className={`next ${moves && props.running ? "catch" : ""}`} data-plug="next"><Successor face={faceBeside(successor, leaver ?? "")} /></div>
        )}
      </div>
      <canvas ref={canvas} aria-hidden="true" />
      {(props.footer || (props.note && !props.intro)) && <div className="foot">{props.footer}{props.note && !props.intro && <div className="note">{props.note}</div>}</div>}
      {props.intro && props.note && <div className="note after">{props.note}</div>}
    </div>
  );
}

function KeepOrCut({ name, choice, choose }: { name: string; choice: boolean | null; choose: (cut: boolean) => void }) {
  return (
    <div className="choice" role="group" aria-label={name}>
      <span className="thumb" aria-hidden="true" style={{ opacity: choice === null ? 0 : 1, transform: `translateX(${choice ? 100 : 0}%)` }} />
      <button type="button" aria-pressed={choice === false} onClick={() => { player.play((i) => i.choose(false)); choose(false); }}>Keep</button>
      <button type="button" aria-pressed={choice === true} onClick={() => { player.play((i) => i.choose(true)); choose(true); }}>Cut</button>
    </div>
  );
}

/** Where this case is. */
export function Phases({ at, children }: { at: 0 | 1 | 2 | null; children?: ReactNode }) {
  return (
    <div className="phases">
      <ol aria-label="Steps">{["Find", "Cut", "Prove"].map((name, n) => <li key={name} aria-current={n === at ? "step" : undefined}>{name}</li>)}</ol>
      {children}
    </div>
  );
}
