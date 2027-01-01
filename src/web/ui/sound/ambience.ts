// The quiet under everything: air through an open doorway, and every string still attached humming in it.
// It never repeats audibly. Long buffers of unrelated lengths are swelled, and bent by a cent or two, by slow random curves.
import { noise } from "./pluck";
import { noteFor, type Scene } from "./score";

export type Room = {
  /** Places of the strings still attached. */
  strings: number[];
  /** 0 is open, 1 is shut. */
  door: number;
  mood: Scene["mood"];
  /** 0 to 1 while the approve button is held. */
  tension: number;
};

/** Half the usual rate is enough for sounds this dark, and halves the memory. */
const RATE = 24000;
const MOST = 9;
/** Seconds of stillness before a proven, empty room goes silent. */
const STILL = 6;
/** Holding the approve button pulls every string up by 60 cents. */
const PULL = 2 ** (60 / 1200) - 1;

type Random = () => number;
type Wave = Float32Array<ArrayBuffer>;
type Hum = { sound: AudioBuffer; speed: number };
type Voice = { level: GainNode; swell: GainNode; sources: AudioBufferSourceNode[] };

/** Every change goes through here, so a new one always starts from wherever the last one had got to. */
function glide(param: AudioParam, to: number, at: number, slowness: number): void {
  param.cancelScheduledValues(at);
  param.setTargetAtTime(to, at, slowness);
}

/** A smooth random curve between -1 and 1. Its end meets its start. */
function curve(length: number, points: number, random: Random): Wave {
  const knots = Array.from({ length: points }, random), out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const at = (i / length) * points, k = Math.floor(at), part = at - k, mix = part * part * (3 - 2 * part);
    out[i] = knots[k]! * (1 - mix) + knots[(k + 1) % points]! * mix;
  }
  return out;
}

/** Everything is stored equally loud. Gains decide the rest. */
function store(context: BaseAudioContext, wave: Wave): AudioBuffer {
  let power = 0;
  for (const v of wave) power += v * v;
  const scale = 1 / Math.sqrt(power / wave.length || 1), sound = context.createBuffer(1, wave.length, RATE);
  sound.copyToChannel(wave.map((v) => v * scale), 0);
  return sound;
}

/**
 * A string rubbed by the draught: noise goes round a loop one wave long and loses its bright part first, as in pluck.ts.
 * The run-up uses the end of the same noise, so the end of the sound meets its start.
 */
function hum(context: BaseAudioContext, frequency: number, random: Random): Hum {
  const length = Math.round(RATE * (12.5 + random() * 1.5)), runUp = RATE * 5;
  const gust = curve(length, 17, random), rub = new Float32Array(length);
  let soft = 0, last = 0;
  for (let i = 0; i < length; i++) { soft += (random() * (0.62 + 0.38 * gust[i]!) - soft) * 0.2; rub[i] = soft; }
  // Damped so that 2 kHz dies in about a second whatever the note.
  const c = 51 / frequency, damp = (2 * c + 1 - Math.sqrt(4 * c + 1)) / (2 * c), lag = damp / (1 - damp);
  const cycle = Math.round(RATE / frequency - lag), keep = 10 ** (-3 / (frequency * 4.5)), contact = Math.round(cycle * 0.21);
  const line = new Float32Array(cycle), out = new Float32Array(length);
  for (let i = -runUp, spot = 0; i < length; i++) {
    const at = i < 0 ? i + length : i, friction = rub[at]! - rub[at < contact ? at - contact + length : at - contact]!;
    last = (line[spot]! * (1 - damp) + last * damp) * keep;
    line[spot] = last + friction * 0.1;
    if (i >= 0) out[i] = last + friction * 0.012;
    if (++spot === cycle) spot = 0;
  }
  // The loop is a whole number of samples. This speed puts the note exactly in tune.
  return { sound: store(context, out), speed: (frequency * (cycle + lag)) / RATE };
}

/** Outside air: soft noise that falls away above a few hundred hertz, without rumble. */
function air(context: BaseAudioContext, seconds: number, random: Random): AudioBuffer {
  const length = Math.round(RATE * seconds), white = new Float32Array(length).map(random), out = new Float32Array(length);
  let fast = 0, slow = 0, rumble = 0;
  for (let i = -RATE; i < length; i++) {
    const x = white[(i + length) % length]!;
    fast += (x - fast) * 0.2; slow += (x - slow) * 0.06;
    const mixed = fast * 0.3 + slow;
    rumble += (mixed - rumble) * 0.045;
    if (i >= 0) out[i] = mixed - rumble;
  }
  return store(context, out);
}

/** A floorboard easing: a few dull slips, never twice the same. */
function board(context: BaseAudioContext, random: Random): AudioBuffer {
  const out = new Float32Array(RATE / 2), slips = Math.round(2 + random()), low = 235 + random() * 45;
  let start = 0.01;
  for (let n = 0; n < slips; n++) {
    const force = 0.7 + random() * 0.3;
    for (const [ratio, mix, fade] of [[1, 1, 0.03], [1.77 + random() * 0.05, 0.5, 0.018], [3 + random() * 0.1, 0.2, 0.009]] as const) {
      for (let i = Math.ceil(start * RATE); i < out.length; i++) {
        const t = i / RATE - start;
        out[i]! += force * mix * Math.min(1, t / 0.003) * Math.exp(-t / fade) * Math.sin(2 * Math.PI * low * ratio * t);
      }
    }
    start += 0.085 + random() * 0.045;
  }
  return store(context, out);
}

export class Ambience {
  private readonly random = noise(4099);
  private readonly master: GainNode;
  private readonly strings: GainNode;
  private readonly bright: BiquadFilterNode;
  private readonly outside: GainNode;
  private readonly door: BiquadFilterNode;
  private readonly weather: AudioBuffer;
  /** Added to the speed of every string, so one change tightens them all. */
  private readonly pull: ConstantSourceNode;
  private readonly always: AudioScheduledSourceNode[] = [];
  private readonly hums = new Map<number, Hum>();
  private readonly voices = new Map<number, Voice>();
  private settling: AudioBufferSourceNode | null = null;
  private before: { key: string; tension: number; halted: boolean; silent: boolean } | null = null;
  private later: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(private readonly context: BaseAudioContext, out: AudioNode) {
    this.master = this.gain(0, out);
    this.strings = this.gain(0, this.master);
    let body: AudioNode = this.strings;
    // The same small wooden body the plucked strings have.
    for (const [frequency, lift] of [[215, 4], [440, 3]] as const) {
      const wood = context.createBiquadFilter();
      wood.type = "peaking"; wood.frequency.value = frequency; wood.gain.value = lift; wood.Q.value = 1.6;
      wood.connect(body); body = wood;
    }
    this.bright = this.lowpass(1700, body);
    this.outside = this.gain(0, this.master);
    this.door = this.lowpass(1500, this.outside);
    // A minute and a half of slow weather, 80 points to the second. Everything reads it from its own place at its own speed.
    const points = 97 * 80;
    this.weather = context.createBuffer(1, points, 8000);
    this.weather.copyToChannel(curve(points, 41, this.random), 0);
    this.pull = context.createConstantSource();
    this.pull.offset.value = 0;
    this.pull.start();
    this.always.push(this.pull);
    for (const seconds of [9.71, 13.37]) {
      const breath = this.gain(0.6, this.door), swell = this.gain(0.38), lift = this.gain(500), drift = this.gain(0.03);
      const slow = this.wander(swell), wind = this.loop(air(context, seconds, this.random), 1, breath);
      // A stronger breath is also a little brighter, as wind is.
      slow.connect(lift); slow.connect(drift);
      swell.connect(breath.gain); lift.connect(this.door.detune); drift.connect(wind.playbackRate);
      this.always.push(slow, wind);
    }
  }

  /** Call as often as you like. The same room again changes nothing. */
  set(room: Room): void {
    if (this.stopped) return;
    const now = this.context.currentTime, { before } = this, shut = Math.max(0, Math.min(1, room.door));
    const tension = Math.round(Math.max(0, Math.min(1, room.tension)) * 50) / 50, halted = room.mood === "halted", proven = room.mood === "proven";
    const notes = [...new Set(room.strings.map(noteFor))].sort((a, b) => a - b).slice(0, MOST), silent = proven && shut > 0.5 && !notes.length;
    const key = JSON.stringify([notes, shut, room.mood, tension]);
    if (key === before?.key) return;
    this.before = { key, tension, halted, silent };
    if (!before) this.settle();
    clearTimeout(this.later);

    for (const [note, voice] of this.voices) if (!notes.includes(note)) { this.release(voice, now); this.voices.delete(note); }
    let made = false;
    for (const note of notes) {
      // Working out a new string takes a few hundredths of a second, so one at a time.
      if (!this.hums.has(note)) {
        if (made) { this.later = setTimeout(() => { this.before = { ...this.before!, key: "" }; this.set(room); }, 60); break; }
        this.hums.set(note, hum(this.context, note, this.random));
        made = true;
      }
      const voice = this.voices.get(note) ?? this.add(note);
      this.voices.set(note, voice);
      glide(voice.level.gain, Math.min(1, (330 / note) ** 0.4), now, 0.7);
      glide(voice.swell.gain, 0.42 - 0.3 * tension, now, 0.2);
    }
    // More strings are fuller, not louder.
    glide(this.strings.gain, (0.0078 / Math.max(1, notes.length) ** 0.45) * (halted ? 0.3 : proven ? 0.5 : 1), now, halted ? 0.12 : 1.2);
    // Once it is proven, the strings left belong to the next person: warmer and softer.
    glide(this.bright.frequency, proven ? 600 : 1700 + 1100 * tension, now, proven ? 0.7 : 0.15);
    if (tension !== (before?.tension ?? 0)) {
      glide(this.pull.offset, tension ? PULL * tension : -0.0016, now, 0.07);
      // Let go, the strings sag a hair flat and then come true.
      if (!tension) this.pull.offset.setTargetAtTime(0, now + 0.45, 0.25);
    }
    glide(this.door.frequency, 1500 * 0.2 ** shut, now, 0.35);
    glide(this.outside.gain, halted ? 0.0002 : 0.0085 * 0.17 ** shut, now, halted ? 0.07 : before?.halted ? 1.4 : 0.5);
    if (!before || silent !== before.silent) {
      glide(this.master.gain, 1, now, before ? 0.4 : 0.8);
      if (silent) { this.master.gain.setTargetAtTime(0, now + STILL, 0.9); this.master.gain.setValueAtTime(0, now + STILL + 9); }
    }
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.later);
    const now = this.context.currentTime;
    glide(this.master.gain, 0, now, 0.08);
    this.pull.onended = () => this.master.disconnect();
    for (const source of [...this.always, ...[...this.voices.values()].flatMap((v) => v.sources), this.settling]) source?.stop(now + 0.8);
    this.voices.clear();
  }

  private gain(value: number, to?: AudioNode): GainNode {
    const node = this.context.createGain();
    node.gain.value = value;
    if (to) node.connect(to);
    return node;
  }
  private lowpass(frequency: number, to: AudioNode): BiquadFilterNode {
    const node = this.context.createBiquadFilter();
    node.type = "lowpass"; node.frequency.value = frequency; node.Q.value = -3;
    node.connect(to);
    return node;
  }
  private loop(sound: AudioBuffer, speed: number, to: AudioNode): AudioBufferSourceNode {
    const source = this.context.createBufferSource();
    source.buffer = sound; source.loop = true; source.playbackRate.value = speed;
    source.connect(to);
    source.start(this.context.currentTime, (0.5 + this.random() * 0.49) * sound.duration);
    return source;
  }
  private wander(to: AudioNode): AudioBufferSourceNode { return this.loop(this.weather, 0.011 + this.random() * 0.003, to); }

  /** Two readings of the same string, a cent or two apart. One slow curve leans from one to the other, so it swells in its own time. */
  private add(note: number): Voice {
    const { sound, speed } = this.hums.get(note)!, level = this.gain(0, this.bright);
    const swell = this.gain(0.42), back = this.gain(-0.6), drift = this.gain(0.0012), slow = this.wander(swell), sources = [slow];
    swell.connect(back); slow.connect(drift);
    for (const lean of [swell, back]) {
      const body = this.gain(0.5, level), string = this.loop(sound, speed * (1 + this.random() * 0.0008), body);
      lean.connect(body.gain); drift.connect(string.playbackRate); this.pull.connect(string.playbackRate);
      sources.push(string);
    }
    return { level, swell, sources };
  }
  /** Only this string dies away, and then its parts are let go. */
  private release({ level, sources }: Voice, now: number): void {
    glide(level.gain, 0, now, 0.13);
    for (const source of sources) source.stop(now + 1.2);
    sources.at(-1)!.onended = () => {
      level.disconnect();
      for (const source of sources) { source.disconnect(); if (source.buffer !== this.weather) this.pull.disconnect(source.playbackRate); }
    };
  }
  /** Once or twice a minute at most, a board settles somewhere. */
  private settle(): void {
    const level = this.gain(0.0045 + this.random() * 0.0015, this.outside), source = this.context.createBufferSource();
    source.buffer = board(this.context, this.random);
    source.connect(level);
    source.onended = () => { level.disconnect(); if (!this.stopped) this.settle(); };
    source.start(this.context.currentTime + 49 + this.random() * 25);
    this.settling = source;
  }
}
