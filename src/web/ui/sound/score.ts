// Pure rules for the background: which string plays when. The strings still attached are the whole band.

/** D major without its tense notes, spread like open strings. One note for each place in the picture. */
const notes = [146.83, 220, 293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.26, 739.99];
export const noteFor = (order: number) => notes[((order % notes.length) + notes.length) % notes.length]!;
export const BASS = 73.42;
export const BEAT = 0.64;

export type Scene = {
  /** Places of the strings still attached. */
  strings: number[];
  mood: "open" | "checking" | "proven" | "halted";
};
export type Played = { frequency: number; level: number; late: number };

/** An order that wanders instead of running up and down a scale. */
const walk = [0, 2, 1, 3, 0, 4, 2, 5, 1, 3, 2, 4, 0, 5, 3, 1];

/** What sounds on one beat. Four bars are played, then two rest, so it never turns into a loop you notice. */
export function beat({ strings, mood }: Scene, count: number, random: () => number): Played[] {
  const bar = Math.floor(count / 8) % 6, place = count % 8, chance = () => (random() + 1) / 2;
  if (mood === "halted" || bar > 3 || !strings.length) return [];
  // Hands are never on the grid: mostly a little late, and later still as a phrase runs out.
  const human = () => chance() * chance() * (0.03 + bar * 0.012);
  // While everything is read again there is only a slow, low pulse. Nothing is settled yet.
  if (mood === "checking") return place % 4 === 0 ? [{ frequency: BASS, level: 0.5, late: 0 }] : [];
  const played: Played[] = [], calm = mood === "proven";
  if (place === 0 && bar % 2 === 0) played.push({ frequency: BASS, level: 0.44 + chance() * 0.08, late: 0 });
  // Each phrase thins towards its end, and starts at another point of the walk.
  if (place === 0 || chance() < (calm ? 0.34 : 0.72 - bar * 0.07)) {
    const step = count * (calm ? 3 : 1) + Math.floor(count / 48) * 5, late = human();
    const at = chance() < 0.2 ? Math.floor(chance() * strings.length) : walk[step % walk.length]!;
    const level = (place % 4 === 0 ? 0.58 : 0.36) + chance() * 0.2;
    played.push({ frequency: noteFor(strings[at % strings.length]!), level, late });
    // Now and then the thumb rolls on to the string beside it.
    if (strings.length > 1 && chance() < 0.12) played.push({ frequency: noteFor(strings[(at + 1) % strings.length]!), level: level * 0.55, late: late + 0.06 + chance() * 0.05 });
  }
  return played;
}
