import assert from "node:assert/strict";
import { test } from "node:test";
import { Ambience, type Room } from "../../src/web/ui/sound/ambience";
import { noteFor } from "../../src/web/ui/sound/score";

/** Just enough of Web Audio to count what is made, scheduled, stopped and let go. */
class Param {
  value = 0;
  calls: [number, number][] = [];
  constructor(private readonly audio: FakeAudio) {}
  cancelScheduledValues(at: number) { this.calls = this.calls.filter(([, when]) => when < at); }
  setTargetAtTime(to: number, at: number) { this.calls.push([to, at]); this.audio.scheduled++; }
  setValueAtTime(to: number, at: number) { this.calls.push([to, at]); this.audio.scheduled++; }
}
class Node {
  to = new Set<unknown>();
  started = false; stops: number | null = null; loop = false;
  buffer: { duration: number } | null = null;
  onended: (() => void) | null = null;
  gain: Param; frequency: Param; detune: Param; Q: Param; offset: Param; playbackRate: Param;
  constructor(audio: FakeAudio) {
    [this.gain, this.frequency, this.detune, this.Q, this.offset, this.playbackRate] = Array.from({ length: 6 }, () => new Param(audio)) as [Param, Param, Param, Param, Param, Param];
  }
  connect(to: unknown) { this.to.add(to); return to; }
  disconnect(to?: unknown) { if (to) { assert.ok(this.to.has(to), "only real connections are undone"); this.to.delete(to); } else this.to.clear(); }
  start() { assert.ok(!this.started); this.started = true; }
  stop(at: number) { assert.ok(this.started); this.stops = at; }
}
class FakeAudio {
  currentTime = 0; scheduled = 0;
  sources: Node[] = []; gains: Node[] = [];
  createGain() { const node = new Node(this); this.gains.push(node); return node; }
  createBiquadFilter() { return new Node(this); }
  createBufferSource() { const node = new Node(this); this.sources.push(node); return node; }
  createConstantSource() { return this.createBufferSource(); }
  createBuffer(_: number, length: number, rate: number) { return { duration: length / rate, copyToChannel() {} }; }
  pass(seconds: number) {
    this.currentTime += seconds;
    for (const s of this.sources) if (s.stops !== null && s.stops <= this.currentTime && s.onended) { const ended = s.onended; s.onended = null; ended(); }
  }
  /** Long sounds still going. */
  playing() { return this.sources.filter((s) => s.loop && s.stops === null).length; }
}
const open: Room = { strings: [], door: 0, mood: "open", tension: 0 };
const start = () => { const audio = new FakeAudio(), out = new Node(audio); return { audio, out, ambience: new Ambience(audio as unknown as BaseAudioContext, out as unknown as AudioNode) }; };

test("the same room again schedules and starts nothing", () => {
  const { audio, ambience } = start();
  ambience.set({ ...open, strings: [2], tension: 0.5 });
  const { scheduled, sources: { length } } = audio;
  ambience.set({ ...open, strings: [2], tension: 0.5 });
  ambience.set({ ...open, strings: [2, 2], tension: 0.501 });
  assert.deepEqual([audio.scheduled, audio.sources.length], [scheduled, length]);
  ambience.stop();
});

test("new strings join one at a time, and a cut one dies alone and lets go of everything", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { audio, ambience } = start(), air = audio.playing();
  ambience.set({ ...open, strings: [0, 3, 5] });
  const each = audio.playing() - air;
  assert.ok(each > 0);
  for (let n = 0; n < 4; n++) t.mock.timers.tick(60);
  assert.equal(audio.playing(), air + 3 * each);
  const pull = audio.sources[0]!, tied = pull.to.size;
  audio.pass(5);
  ambience.set({ ...open, strings: [0, 5] });
  const gone = audio.sources.filter((s) => s.loop && s.stops !== null);
  assert.equal(gone.length, each);
  assert.ok(gone.every((s) => s.stops! > 5 && s.stops! <= 6.5));
  audio.pass(2);
  assert.ok(gone.every((s) => s.to.size === 0));
  assert.equal(pull.to.size, (tied / 3) * 2);
  assert.equal(audio.playing(), air + 2 * each);
  ambience.stop();
});

test("there are never more than nine strings, and places that share a note share a string", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { audio, ambience } = start(), air = audio.playing();
  ambience.set({ ...open, strings: [1] });
  const each = audio.playing() - air;
  assert.equal(noteFor(1), noteFor(11));
  ambience.set({ ...open, strings: [1, 11] });
  assert.equal(audio.playing(), air + each);
  ambience.set({ ...open, strings: Array.from({ length: 14 }, (_, n) => n) });
  for (let n = 0; n < 12; n++) t.mock.timers.tick(60);
  assert.equal(audio.playing(), air + 9 * each);
  ambience.stop();
});

test("only a proven, shut and empty room goes silent, and it can wake again", () => {
  const { audio, ambience } = start(), master = audio.gains[0]!.gain, last = () => master.calls.at(-1)!;
  ambience.set({ ...open, door: 0.3, mood: "proven" });
  assert.equal(last()[0], 1);
  ambience.set({ ...open, door: 1, mood: "halted" });
  assert.equal(last()[0], 1);
  ambience.set({ ...open, door: 1, mood: "proven" });
  assert.equal(last()[0], 0);
  assert.ok(last()[1] >= 6);
  audio.pass(3);
  ambience.set(open);
  assert.equal(last()[0], 1);
  ambience.stop();
});

test("stop ends every sound, once, and nothing starts after it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { audio, out, ambience } = start();
  ambience.set({ ...open, strings: [0, 1, 2] });
  t.mock.timers.tick(60);
  ambience.stop();
  const { length } = audio.sources;
  ambience.stop();
  ambience.set({ ...open, strings: [4] });
  t.mock.timers.tick(500);
  audio.pass(2);
  assert.equal(audio.sources.length, length);
  assert.ok(audio.sources.every((s) => s.started && s.stops !== null));
  assert.ok(audio.gains.every((g) => !g.to.has(out)));
});
