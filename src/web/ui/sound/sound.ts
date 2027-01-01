// The one player. It decides when anything may be heard. What it sounds like is in instrument.ts and ambience.ts.
import { Ambience, type Room } from "./ambience";
import { Instrument } from "./instrument";
import { noise } from "./pluck";
import { BEAT, beat } from "./score";

const KEY = "exitproof-sound";
/** Away from a case: an open door, and the background plays a few loose strings. */
const room: Room = { strings: [], door: 0.3, mood: "proven", tension: 0 }, idle = [0, 1, 2, 4];

/** The one player for the page. It starts after the first press, because browsers and people both expect that. */
class Player {
  on = true;
  private context: AudioContext | null = null;
  private instrument: Instrument | null = null;
  private ambience: Ambience | null = null;
  private scene: Room | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private count = 0;
  private next = 0;
  private readonly random = noise(2027);
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  isOn = () => this.on;

  /** Reads the saved choice. People who ask for less motion start without sound. */
  load(): void {
    let saved: string | null = null;
    try { saved = localStorage.getItem(KEY); } catch { /* Private windows may refuse. */ }
    this.set(saved ? saved === "on" : !window.matchMedia("(prefers-reduced-motion: reduce)").matches, false);
  }
  set(on: boolean, save = true): void {
    this.on = on;
    if (save) try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* Works until the page closes. */ }
    if (on && save) this.start(); else if (!on) void this.context?.suspend();
    for (const listener of this.listeners) listener();
  }
  /** Call from a press. */
  start = (): void => {
    if (!this.on || document.hidden) return;
    if (!this.context) {
      if (!("AudioContext" in window)) return;
      this.context = new AudioContext({ latencyHint: "interactive" });
      this.instrument = new Instrument(this.context);
      this.ambience = new Ambience(this.context, this.context.destination);
      this.ambience.set(this.scene ?? room);
      this.next = this.context.currentTime + 1.2;
      this.timer = setInterval(this.fill, 200);
    }
    void this.context.resume().catch(() => { /* Let a later gesture retry audio. */ });
  };
  hide = (): void => { if (document.hidden) void this.context?.suspend(); else if (this.context) this.start(); };
  stop(): void { clearInterval(this.timer); this.ambience?.stop(); this.ambience = null; void this.context?.close(); this.context = null; this.instrument = null; }

  show(scene: Room | null): void { this.scene = scene; this.ambience?.set(scene ?? room); }
  play(sound: (instrument: Instrument) => void): void { if (this.on && this.instrument && !document.hidden && this.context?.state === "running") sound(this.instrument); }

  /** Keeps the next half second of background ready. */
  private fill = (): void => {
    const { context, instrument } = this;
    if (!context || !instrument || !this.on || document.hidden || context.state !== "running") return;
    if (this.next < context.currentTime) this.next = context.currentTime + 0.05;
    for (; this.next < context.currentTime + 0.5; this.next += BEAT) {
      for (const { frequency, level, late } of beat(this.scene ?? { ...room, strings: idle }, this.count, this.random)) instrument.background(frequency, level, this.next + late);
      this.count++;
    }
  };
}
export const player = new Player();
