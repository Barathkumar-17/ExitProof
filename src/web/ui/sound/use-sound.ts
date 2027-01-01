"use client";
import { useEffect, useRef } from "react";
import type { Row } from "../../scene";
import type { Line } from "../scene/strings";
import { player } from "./sound";

type Input = { rows: Row[]; lines: Line[]; holding: boolean; leaving: boolean; proven: boolean; halted: boolean; searching: boolean; door: number };
const results = ["closed", "still_open", "unknown"];

/** Gives the picture its sound. Only strings that are still attached are in the background. */
export function useSound({ rows, lines, holding, leaving, proven, halted, searching, door }: Input): void {
  const attached = lines.filter((l) => !l.cut && (l.from === "leaver") !== proven).map((l) => l.order);
  const mood = halted ? "halted" as const : rows.some((r) => r.pose === "reading") ? "checking" as const : proven ? "proven" as const : "open" as const;
  const scene = JSON.stringify({ strings: attached, door, mood, tension: holding ? 1 : 0 }), poses = JSON.stringify(rows.map((r) => [r.id, r.pose, r.work]));
  useEffect(() => { player.show(JSON.parse(scene)); }, [scene]);
  useEffect(() => () => player.show(null), []);

  const before = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    const now = JSON.parse(poses) as [string, Row["pose"], boolean][], old = before.current;
    before.current = new Map(now.map(([id, pose]) => [id, pose]));
    const changed = now.map(([id, pose, work], order) => ({ was: old?.get(id), pose, work, order })).filter((r) => r.was && r.was !== r.pose);
    // Several at once is a jump in the replay, not something that just happened.
    if (changed.length !== 1) return;
    const { was, pose, work, order } = changed[0]!;
    if (pose === "stuck") player.play((i) => i.ask());
    if (was === "reading" && results.includes(pose)) player.play((i) => i.result(order, pose === "closed"));
    else if (work && pose === "moved") player.play((i) => i.hand(order));
  }, [poses]);

  // The magnifier taps the glass as it moves from one thing to the next.
  const looking = searching || rows.some((r) => r.pose === "reading" || r.pose === "looking");
  useEffect(() => {
    if (!looking) return;
    let timer: ReturnType<typeof setTimeout>;
    const tap = () => { player.play((i) => i.look()); timer = setTimeout(tap, 520 + Math.random() * 380); };
    timer = setTimeout(tap, 300);
    return () => clearTimeout(timer);
  }, [looking]);
  // It ended with something still open: the door moves, but never latches.
  const ended = rows.length > 0 && !proven && rows.every((r) => results.includes(r.pose)), wasEnded = useRef(ended);
  useEffect(() => { if (ended && !wasEnded.current) player.play((i) => i.ajar()); wasEnded.current = ended; }, [ended]);
  useEffect(() => { if (leaving) player.play((i) => i.leave()); }, [leaving]);
  useEffect(() => {
    if (!holding) return;
    let timer: ReturnType<typeof setTimeout>, turn = 0;
    const peg = () => { const tension = Math.min(1, turn++ / 9); player.play((i) => i.peg(tension)); timer = setTimeout(peg, 140 - tension * 62); };
    peg();
    return () => clearTimeout(timer);
  }, [holding]);
}
