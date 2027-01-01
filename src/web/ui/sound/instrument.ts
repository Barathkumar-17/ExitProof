// Everything you hear. Each sound is something you can see: a string, scissors, a peg, a door, a footstep.
import { noise, pluck, type Blow, type Random, rubbed, struck, type Thing, tune } from "./pluck";
import { BASS, noteFor } from "./score";

type Strike = { frequency: number; level: number; when?: number; bright?: number; ring?: number; bend?: number; to?: AudioNode };
type Hit = { when?: number; level: number; speed?: number };
/** `from` and `to` are where the rub sits in Hz as it starts and ends. It swells, then stops quickly. */
type Rub = { when?: number; seconds: number; from: number; to?: number; level: number; q?: number; fade?: number };

/** What the things in the picture are made of. */
const things = {
  door: { modes: [113, 158, 197, 246, 311, 367, 452, 548, 661, 812, 1004, 1290, 1640], ring: 0.24 },
  hinge: { modes: [246, 311, 367, 452, 548, 661, 812, 1004, 1290], ring: 0.06 },
  boards: { modes: [126, 171, 229, 302, 394, 521, 706, 940], ring: 0.13 },
  peg: { modes: [418, 690, 1130, 1490, 2070, 2680], ring: 0.07 },
  felt: { modes: [184, 271, 402, 655, 980], ring: 0.06 },
  glass: { modes: [1180, 1730, 2390, 3260, 4480, 5900], ring: 0.045 },
  steel: { modes: [1420, 2260, 3540, 5180, 6930, 8800], ring: 0.07 },
  brass: { modes: [960, 1580, 2310, 3720, 5240], ring: 0.055 },
} satisfies Record<string, Thing>;

/** Wood that sticks and slips: many tiny knocks at uneven gaps, swelling and easing off. */
function creak(seconds: number, gap: number, random: Random): Blow[] {
  const blows: Blow[] = [];
  for (let at = 0; at < seconds; at += gap * (1 + 0.4 * random()) * (1 + 0.7 * (at / seconds)))
    blows.push({ at, force: Math.sin(Math.PI * (0.1 + 0.85 * (at / seconds))) * (0.7 + 0.3 * random()), touch: 0.0007 });
  return blows;
}

/** Each way of hitting something, by name. */
const blows = {
  knuckle: [things.door, () => [{ at: 0, force: 1, touch: 0.0011 }]],
  slam: [things.door, (random) => [{ at: 0, force: 1, touch: 0.0026 }, { at: 0.016 + 0.003 * random(), force: 0.35, touch: 0.003 }]],
  lean: [things.door, () => [{ at: 0, force: 1, touch: 0.0028 }]],
  hinge: [things.hinge, (random) => creak(0.34, 0.011, random)],
  heel: [things.boards, () => [{ at: 0, force: 1, touch: 0.003 }]],
  sole: [things.boards, () => [{ at: 0, force: 1, touch: 0.005 }]],
  peg: [things.peg, () => [{ at: 0, force: 1, touch: 0.0007 }]],
  turn: [things.peg, (random) => creak(0.16, 0.026, random)],
  felt: [things.felt, () => [{ at: 0, force: 1, touch: 0.0018 }]],
  nail: [things.glass, () => [{ at: 0, force: 1, touch: 0.0005 }]],
  blades: [things.steel, (random) => [{ at: 0, force: 1, touch: 0.0004 }, { at: 0.011 + 0.002 * random(), force: 0.5, touch: 0.0006 }]],
  // The tongue rides over the plate, then drops into it.
  latch: [things.brass, (random) => [{ at: 0, force: 0.45, touch: 0.0007 }, { at: 0.018 + 0.003 * random(), force: 1, touch: 0.0006 }]],
} satisfies Record<string, [Thing, (random: Random) => Blow[]]>;
type BlowName = keyof typeof blows;

/** Versions kept of each sound, so that the same thing twice is not the same sound twice. */
const VERSIONS = 3;
/** The ways a string is played: cut loose, touched by a finger, or heard in the background. */
const SLACK = { bright: 0.6, ring: 0.42 }, FINGER = { bright: 0.35, ring: 1.6 }, BACKGROUND = { bright: 0.2, ring: 2.8 };

/** Works on any audio clock, so a test can render it without speakers. */
export class Instrument {
  private readonly out: GainNode;
  private readonly music: GainNode;
  /** Things that are not strings. They are in the same room, but not in the body of the guitar. */
  private readonly objects: GainNode;
  private readonly made = new Map<string, AudioBuffer[]>();
  private readonly later: (() => void)[] = [];
  private working = false;
  private foot = 1;

  constructor(private readonly context: BaseAudioContext, private readonly random: Random = noise(11)) {
    const { sampleRate: rate } = context;
    const limit = context.createDynamicsCompressor();
    limit.threshold.value = -14; limit.ratio.value = 6; limit.attack.value = 0.004; limit.release.value = 0.2;
    limit.connect(context.destination);
    this.out = context.createGain();
    this.out.gain.value = 0.45;
    // A wooden body: three resonances every small guitar has. Then a little of a small, furnished room.
    let body: AudioNode = this.out;
    for (const [frequency, gain, q] of [[108, 5, 1.4], [215, 3.5, 1.8], [2900, -7, 0.7]] as const) {
      const filter = context.createBiquadFilter();
      filter.type = "peaking"; filter.frequency.value = frequency; filter.gain.value = gain; filter.Q.value = q;
      body = body.connect(filter);
    }
    body.connect(limit);
    const length = Math.round(rate * 0.75), room = context.createBuffer(2, length, rate);
    for (const side of [0, 1]) {
      const data = room.getChannelData(side);
      for (let i = 0, soft = 0; i < length; i++) data[i] = (soft += (random() - soft) * 0.22) * (1 - i / length) ** 3.2;
    }
    const space = context.createConvolver(), wet = context.createGain(), far = context.createGain();
    space.buffer = room; wet.gain.value = 0.34;
    body.connect(space).connect(wet).connect(limit);
    this.objects = context.createGain();
    this.objects.gain.value = 0.55; far.gain.value = 0.35;
    this.objects.connect(limit);
    this.objects.connect(far).connect(space);
    this.music = context.createGain();
    this.music.gain.value = 0.28;
    this.music.connect(this.out);
    this.warm();
  }

  private now(wait = 0): number { return this.context.currentTime + wait; }
  /** A number close to this one. Nobody does the same thing twice. */
  private about(value: number, spread = 0.12): number { return value * (1 + spread * this.random()); }

  /** Makes the usual sounds ahead of time. */
  private warm(): void {
    for (const name of Object.keys(blows) as BlowName[]) this.soon(() => this.blow(name));
    this.soon(() => this.rubbing());
    for (const { bright, ring } of [FINGER, SLACK, BACKGROUND])
      for (let order = 0; order < 10; order++) this.soon(() => this.string(noteFor(order), bright, ring));
    this.soon(() => this.string(BASS, BACKGROUND.bright, 3.4));
  }
  /** Does one small job at a time with pauses between, so that the page never waits. */
  private soon(job: () => void): void {
    this.later.push(job);
    if (this.working) return;
    this.working = true;
    const next = () => {
      const job = this.context.state === "closed" ? undefined : this.later.shift();
      if (!job) { this.working = false; return; }
      job();
      setTimeout(next, 20);
    };
    setTimeout(next, 0);
  }
  /** One of the versions made so far. Only the very first is made on the spot, and the others follow soon. */
  private version(key: string, make: () => Float32Array<ArrayBuffer>): AudioBuffer {
    const made = this.made.get(key) ?? [];
    const add = () => {
      const wave = make(), buffer = this.context.createBuffer(1, wave.length, this.context.sampleRate);
      buffer.copyToChannel(wave, 0);
      made.push(buffer);
    };
    if (!made.length) {
      add();
      this.made.set(key, made);
      for (let n = 1; n < VERSIONS; n++) this.soon(add);
    }
    return made[Math.floor((this.random() + 1) * 0.5 * made.length) % made.length]!;
  }
  private string(frequency: number, bright: number, ring: number): AudioBuffer {
    return this.version(`${frequency} ${bright} ${ring}`, () => pluck(this.context.sampleRate, frequency, { bright, ring, seed: 1 + Math.round((this.random() + 1) * 1e6) }));
  }
  private blow(name: BlowName): AudioBuffer {
    const [thing, when] = blows[name];
    return this.version(name, () => struck(this.context.sampleRate, thing, when(this.random), this.random));
  }
  private rubbing(): AudioBuffer { return this.version("rub", () => rubbed(this.context.sampleRate, this.random)); }

  /** Plays a source once through these nodes and lets go of them all when it ends. */
  private once(source: AudioBufferSourceNode, through: AudioNode[], to: AudioNode): void {
    const nodes = [source, ...through, to];
    for (let i = 1; i < nodes.length; i++) nodes[i - 1]!.connect(nodes[i]!);
    source.onended = () => { for (const node of nodes.slice(0, -1)) node.disconnect(); };
  }

  strike({ frequency, level, when = this.now(), bright = FINGER.bright, ring = FINGER.ring, bend, to = this.out }: Strike): void {
    const source = this.context.createBufferSource(), gain = this.context.createGain(), speed = tune(this.context.sampleRate, frequency);
    source.buffer = this.string(frequency, bright, ring);
    source.playbackRate.setValueAtTime(speed, when);
    if (bend) source.playbackRate.exponentialRampToValueAtTime(speed * bend, when + 0.2);
    gain.gain.value = this.about(level, 0.08);
    this.once(source, [gain], to);
    source.start(when);
  }
  private hit(name: BlowName, { when = this.now(), level, speed = 1 }: Hit): void {
    const source = this.context.createBufferSource(), gain = this.context.createGain();
    source.buffer = this.blow(name);
    source.playbackRate.value = this.about(speed, 0.03);
    gain.gain.value = this.about(level);
    this.once(source, [gain], this.objects);
    source.start(when);
  }
  private rub({ when = this.now(), seconds, from, to = from, level, q = 1.1, fade = 0.03 }: Rub): void {
    const source = this.context.createBufferSource(), filter = this.context.createBiquadFilter(), gain = this.context.createGain(), end = when + seconds;
    source.buffer = this.rubbing();
    filter.type = "bandpass"; filter.Q.value = q;
    filter.frequency.setValueAtTime(this.about(from), when);
    filter.frequency.exponentialRampToValueAtTime(this.about(to), end);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(this.about(level), when + seconds * 0.7);
    gain.gain.linearRampToValueAtTime(0, end + fade);
    this.once(source, [filter, gain], this.objects);
    source.start(when, (this.random() + 1) * 0.3, seconds + fade + 0.01);
  }

  /** A string is touched, or reaches its socket. */
  touch(order: number, force = 0.5): void { this.strike({ frequency: noteFor(order), level: 0.1 + force * 0.34 }); }
  /** One blade slides along the other, they meet, and the string between them goes slack. */
  snip(order: number): void {
    const meet = this.now(this.about(0.055));
    this.rub({ seconds: 0.05, from: 2600, to: 5600, level: 0.5, fade: 0.008 });
    this.hit("blades", { when: meet, level: 0.3 });
    this.hit("peg", { when: meet + 0.006, level: 0.2, speed: 0.9 });
    this.strike({ frequency: noteFor(order), level: 0.42, when: meet, ...SLACK, bend: this.about(0.86, 0.03) });
  }
  /** Work goes from one person to the next: a finger slides along the string, and the same string sounds again, softer. */
  hand(order: number): void {
    const slide = this.about(0.11);
    this.rub({ seconds: slide, from: 900, to: 1700, level: 0.35, q: 1.4 });
    this.strike({ frequency: noteFor(order), level: 0.26, when: this.now(slide) });
  }
  /** A saved result. Closed is a peg pressed home with a trace of its note. Anything else is a dull knock with no note, so it never sounds like success. */
  result(order: number, closed: boolean): void {
    if (!closed) { this.hit("lean", { level: 0.4, speed: 1.15 }); return; }
    const home = this.now(0.03);
    this.rub({ seconds: 0.028, from: 1100, level: 0.2, fade: 0.006 });
    this.hit("peg", { when: home, level: 0.34 });
    this.hit("felt", { when: home, level: 0.3 });
    this.strike({ frequency: noteFor(order), level: 0.13, when: home, ...SLACK });
  }
  /** One click of a tuning peg. The strings are being tightened. */
  peg(tension: number): void { this.hit("peg", { level: 0.16 + tension * 0.14, speed: 0.85 + tension * 0.3 }); }
  /** The two answers about a key. Cut opens the blades. Keep turns the peg and tightens the string a little. */
  choose(cut: boolean): void {
    if (cut) {
      this.hit("blades", { level: 0.13 });
      this.rub({ seconds: 0.05, from: 4800, to: 2400, level: 0.4, fade: 0.02 });
    } else {
      this.hit("turn", { level: 0.24 });
      this.strike({ frequency: noteFor(1), level: 0.2, when: this.now(0.02), ...SLACK, bend: 1.06 });
    }
  }
  /** A button, like a felted key reaching the bottom. */
  press(): void { this.hit("felt", { level: 0.34 }); }
  /** A fingernail on glass, once or twice, while something is read. */
  look(): void {
    this.hit("nail", { level: 0.2 });
    if (this.random() > 0.2) this.hit("nail", { when: this.now(this.about(0.095)), level: 0.12 });
  }
  /** Two knuckles on the door. Someone is needed. */
  ask(): void {
    for (const [at, level] of [[0, 0.5], [this.about(0.19, 0.08), 0.38]] as const) {
      this.hit("knuckle", { when: this.now(at), level });
      this.hit("peg", { when: this.now(at), level: level * 0.25 });
    }
  }
  /** The door moves, rests against its frame and does not latch. */
  ajar(): void {
    this.hit("hinge", { level: 0.3 });
    this.hit("lean", { when: this.now(this.about(0.42, 0.05)), level: 0.22 });
  }
  private step(when: number, level: number): void {
    this.foot = -this.foot;
    const speed = 1 + 0.045 * this.foot;
    this.hit("heel", { when, level, speed });
    this.hit("sole", { when: when + this.about(0.07), level: level * 0.45, speed: speed * 1.1 });
    this.rub({ when: when + 0.03, seconds: 0.05, from: 650, level: level * 0.3, q: 0.8 });
  }
  /** Steps going away, the door, its latch, and then a guitar being put down. Timed to the picture. */
  leave(): void {
    for (const [n, at] of [0.98, 1.16, 1.34, 1.52, 1.7].entries()) this.step(this.now(at + 0.01 * this.random()), 0.42 - n * 0.06);
    const shut = this.now(2.12), latch = shut + this.about(0.12, 0.05);
    this.rub({ when: shut - 0.03, seconds: 0.05, from: 500, to: 260, level: 0.7, q: 0.6, fade: 0.14 });
    this.hit("slam", { when: shut, level: 0.62 });
    this.hit("latch", { when: latch, level: 0.34 });
    this.hit("peg", { when: latch + 0.018, level: 0.22 });
    // Its body touches the floor and three open strings stir. There is no third in it, so it does not celebrate.
    const down = shut + 0.75;
    this.hit("sole", { when: down, level: 0.24 });
    for (const [n, frequency] of [146.83, 220, 293.66].entries()) this.strike({ frequency, level: 0.11 - n * 0.02, when: down + n * this.about(0.018), ...BACKGROUND });
  }
  background(frequency: number, level: number, when: number): void {
    this.strike({ frequency, level, when, bright: BACKGROUND.bright, ring: frequency === BASS ? 3.4 : BACKGROUND.ring, to: this.music });
  }
}
