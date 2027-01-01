// The waves of real things, worked out sample by sample: a plucked string, something hard being hit, something rubbing.
// No samples and no downloads.

type Wave = Float32Array<ArrayBuffer>;
/** Gives numbers from -1 to 1. */
export type Random = () => number;

/** The same seed always gives the same numbers, so a sound can be made again. */
export function noise(seed: number): Random {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 2 ** 31 - 1;
  };
}

/** What is left after this many samples of something that falls by 60 dB in `seconds`. */
const left = (samples: number, rate: number, seconds: number) => 10 ** ((-3 * samples) / (rate * seconds));

/** One pole that lets the lows through whole and passes `turn` (radians per sample) at `gain`. */
function poleFor(gain: number, turn: number): number {
  const half = (1 - gain * gain * Math.cos(turn)) / (1 - gain * gain);
  return half - Math.sqrt(half * half - 1);
}

/** Takes out any steady offset, fades the end to nothing and sets the peak to 0.95. */
function finish(wave: Wave, rate: number, fadeSeconds: number): Wave {
  const keep = Math.exp((-2 * Math.PI * 30) / rate), fade = Math.min(wave.length / 2, rate * fadeSeconds);
  let last = 0, level = 0, top = 1e-9;
  for (let i = 0; i < wave.length; i++) {
    const now = wave[i]!;
    level = now - last + keep * level;
    last = now;
    wave[i] = level * Math.min(1, (wave.length - 1 - i) / fade);
    top = Math.max(top, Math.abs(wave[i]!));
  }
  for (let i = 0; i < wave.length; i++) wave[i]! *= 0.95 / top;
  return wave;
}

/**
 * A plucked nylon string (an extended Karplus-Strong loop), already in tune. Its upper partials die first.
 * bright: 0 is the pad of a thumb, 1 is a nail. ring: seconds until it has faded. seed: each one is a slightly different pluck.
 */
export function pluck(rate: number, frequency: number, { bright = 0.35, ring = 2.4, seed = 7 } = {}): Wave {
  const random = noise(seed), out = new Float32Array(Math.ceil(rate * ring)), period = rate / frequency, turn = (2 * Math.PI) / period;

  // The loop loses a little of everything on each pass, and much more of the highs. A short string still keeps a few partials.
  const upper = Math.min(rate * 0.4, Math.max(3000, 6 * frequency)), loss = left(period, rate, ring);
  const pole = poleFor(left(period, rate, Math.min(ring * 0.6, 0.16 + 0.34 * bright)) / loss, (2 * Math.PI * upper) / rate);
  // One pass is a whole number of samples, the delay of that damping, and an all-pass for the fraction left over.
  const damping = Math.atan2(pole * Math.sin(turn), 1 - pole * Math.cos(turn)) / turn;
  const whole = Math.floor(period - damping - 0.5), fraction = period - damping - whole;
  const allpass = Math.sin(((1 - fraction) * turn) / 2) / Math.sin(((1 + fraction) * turn) / 2);

  // The finger gives a rounded push with some skin noise. It is heard again, upside down, from the near end of the string.
  const push = rate * (0.0016 - 0.0009 * bright), rub = Math.round(rate * 0.005), nearEnd = Math.round(period * (0.24 + 0.05 * random()));
  const finger = new Float32Array(rub + nearEnd), soften = 1 - Math.exp((-2 * Math.PI * (700 + 2200 * bright)) / rate);
  for (let i = 0, soft = 0; i < rub; i++) {
    const pushing = i < push ? 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / push) : 0;
    soft += soften * (pushing + 0.22 * random() * Math.sin((Math.PI * i) / rub) ** 2 - soft);
    finger[i]! += soft;
    finger[i + nearEnd]! -= soft;
  }

  const line = new Float32Array(whole);
  let damped = 0, before = 0, now = 0;
  for (let i = 0, at = 0; i < out.length; i++) {
    damped += (1 - pole) * (line[at]! * loss - damped);
    now = allpass * (damped - now) + before;
    before = damped;
    line[at] = out[i] = now + (i < finger.length ? finger[i]! : 0);
    if (++at === whole) at = 0;
  }
  return finish(out, rate, Math.min(0.2, ring * 0.3));
}
/** How much faster to play a pluck to be in tune. It already is. */
export const tune = (_rate: number, _frequency: number) => 1;

/** The ways a thing rings, in Hz, and the seconds its lowest one takes to fade. Higher ones stop sooner. */
export type Thing = { modes: readonly number[]; ring: number };
/** One knock: when it lands, how hard, and for how long the two things touch. A longer touch is softer and duller. */
export type Blow = { at: number; force: number; touch: number };

/** A thing being hit. Where it is hit, which differs each time, decides which of its ways of ringing are woken. */
export function struck(rate: number, { modes, ring }: Thing, blows: Blow[], random: Random): Wave {
  const last = blows[blows.length - 1]!, out = new Float32Array(Math.ceil(rate * (last.at + last.touch + ring + 0.02))), push = new Float32Array(out.length);
  for (const { at, force, touch } of blows) {
    const start = Math.round(at * rate), length = Math.max(3, Math.round(touch * rate));
    for (let i = 0; i < length; i++) push[start + i]! += (force / length) * (1 - Math.cos((2 * Math.PI * (i + 0.5)) / length));
  }
  const spot = 0.3 + 0.1 * random();
  modes.forEach((mode, n) => {
    const turn = (2 * Math.PI * mode * (1 + 0.006 * random())) / rate, keep = left(1, rate, ring * (modes[0]! / mode) ** 0.6);
    const a = 2 * keep * Math.cos(turn), b = keep * keep, strength = Math.sin(Math.PI * (n + 1) * spot) * (1 + 0.2 * random()) * Math.sin(turn);
    for (let i = 0, one = 0, two = 0; i < out.length; i++) {
      const now = strength * push[i]! + a * one - b * two;
      two = one; one = now;
      out[i]! += now;
    }
  });
  return finish(out, rate, 0.02);
}

/** A second of skin, cloth or steel rubbing: it catches and lets go instead of hissing evenly. */
export function rubbed(rate: number, random: Random): Wave {
  const out = new Float32Array(rate), release = left(1, rate, 0.06);
  for (let i = 0, grip = 0; i < rate; i++) {
    grip = random() > 0.976 ? 0.65 + 0.35 * random() : grip * release;
    out[i] = random() * (0.25 + grip);
  }
  return finish(out, rate, 0.02);
}
