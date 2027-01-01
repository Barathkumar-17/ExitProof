import assert from "node:assert/strict";
import { test } from "node:test";
import { Instrument } from "../../src/web/ui/sound/instrument";
import { noise, pluck, tune } from "../../src/web/ui/sound/pluck";
import { BASS, beat, noteFor, type Scene } from "../../src/web/ui/sound/score";

const play = (scene: Scene, beats = 480) => { const random = noise(3); return Array.from({ length: beats }, (_, n) => beat(scene, n, random)); };

test("only strings that are still attached are heard, and none when all are cut", () => {
  const attached = [1, 4];
  const heard = new Set(play({ strings: attached, mood: "open" }).flat().map((p) => p.frequency));
  assert.deepEqual([...heard].sort((a, b) => a - b), [BASS, ...attached.map(noteFor)].sort((a, b) => a - b));
  for (const mood of ["open", "checking", "proven", "halted"] as const) assert.equal(play({ strings: [], mood }).flat().length, 0);
});

test("the background stops while the worker is stopped and rests for two bars in six", () => {
  assert.equal(play({ strings: [0, 1], mood: "halted" }).flat().length, 0);
  const beats = play({ strings: [0, 1, 2], mood: "open" }, 48);
  assert.ok(beats.slice(0, 32).flat().length > 12);
  assert.equal(beats.slice(32).flat().length, 0);
});

const largest = (wave: Float32Array) => wave.reduce((top, v) => Math.max(top, Math.abs(v)), 0);

test("a string starts at full size, never clips, has no offset and fades out", () => {
  const rate = 44100, wave = pluck(rate, 220);
  assert.ok(largest(wave.subarray(0, 0.1 * rate)) > 0.3 && largest(wave) <= 1);
  assert.ok(largest(wave.subarray(2.2 * rate)) < 0.01);
  assert.ok(Math.abs(wave.reduce((sum, v) => sum + v, 0) / wave.length) < 1e-4);
});

test("every string is within 5 cents of its note", () => {
  for (const rate of [44100, 48000]) for (const frequency of [BASS, ...Array.from({ length: 10 }, (_, n) => noteFor(n))]) {
    const wave = pluck(rate, frequency), speed = tune(rate, frequency), at = Math.round(0.1 * rate), cycles = 20;
    // Twenty cycles later the wave lines up with itself again. Finds where, to a fraction of a sample.
    const match = (lag: number) => { let sum = 0; for (let i = 0; i < 6000; i++) sum += wave[at + i]! * wave[at + i + lag]!; return sum; };
    const expected = (cycles * rate) / (frequency / speed), middle = Math.round(expected);
    const reach = Math.floor(expected / cycles / 3), lags = Array.from({ length: 2 * reach + 1 }, (_, n) => middle - reach + n);
    const best = lags.reduce((a, b) => (match(b) > match(a) ? b : a)), [before, top, after] = [match(best - 1), match(best), match(best + 1)];
    const exact = best + (before - after) / (2 * (before - 2 * top + after));
    assert.ok(Math.abs(1200 * Math.log2(expected / exact)) < 5, `${frequency} Hz at ${rate}`);
  }
});

test("no two plucks are quite the same", () => {
  const [one, two, again] = [1, 2, 1].map((seed) => pluck(44100, 220, { seed }));
  assert.deepEqual(one, again);
  assert.ok(one!.some((v, i) => Math.abs(v - two![i]!) > 0.01));
});

/** Just enough of an audio clock to see what is connected, started and let go. */
function clock() {
  const sources: { started: boolean; buffer: unknown; onended: (() => void) | null; connected: boolean }[] = [];
  const nodes = new Set<object>();
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (extra: object = {}) => {
    const made = { gain: param(), frequency: param(), Q: param(), threshold: param(), ratio: param(), attack: param(), release: param(), ...extra, connect: (to: object) => { nodes.add(made); return to; }, disconnect: () => { nodes.delete(made); } };
    return made;
  };
  const context = {
    sampleRate: 8000, currentTime: 0, state: "running", destination: {},
    createGain: () => node(), createBiquadFilter: () => node(), createConvolver: () => node(), createDynamicsCompressor: () => node(),
    createBuffer: (_: number, length: number) => { const data = new Float32Array(length); return { length, getChannelData: () => data, copyToChannel: (wave: Float32Array) => data.set(wave) }; },
    createBufferSource: () => { const source = node({ playbackRate: param(), buffer: null, onended: null, started: false, start() { source.started = true; } }) as unknown as (typeof sources)[number]; sources.push(source); return source; },
  };
  return { context, sources, nodes };
}

test("every sound plays something and lets go of all of it", () => {
  const { context, sources, nodes } = clock(), instrument = new Instrument(context as unknown as BaseAudioContext), standing = nodes.size;
  const sounds: [string, () => void][] = [
    ["touch", () => instrument.touch(1, 0.5)], ["snip", () => instrument.snip(2)], ["hand", () => instrument.hand(3)],
    ["closed", () => instrument.result(4, true)], ["not closed", () => instrument.result(4, false)], ["peg", () => instrument.peg(0.5)],
    ["cut", () => instrument.choose(true)], ["keep", () => instrument.choose(false)], ["press", () => instrument.press()], ["look", () => instrument.look()],
    ["ask", () => instrument.ask()], ["ajar", () => instrument.ajar()], ["leave", () => instrument.leave()], ["background", () => instrument.background(220, 0.5, 1)],
  ];
  for (const [name, play] of sounds) {
    sources.length = 0;
    play();
    assert.ok(sources.length && sources.every((s) => s.started && s.buffer && s.onended), name);
    for (const source of sources) source.onended!();
    assert.equal(nodes.size, standing, name);
  }
  context.state = "closed";
});
