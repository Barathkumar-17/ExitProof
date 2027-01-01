// A face drawn from a name: the same name always looks the same. No colour here is used for a status.
export type Face = { skin: string; neck: string; hair: string; back: string; front: string; top: string; sleeve: string };

const bob = ["M56 92C50 38 80 20 110 20C140 20 170 38 164 92C165 116 158 128 146 128H74C62 128 55 116 56 92Z", "M65 82C64 46 88 32 114 34C140 36 156 54 155 82C134 80 116 70 108 54C100 70 84 80 65 82Z"] as const;
const short = ["M62 80C56 38 84 22 110 22C136 22 164 38 158 80Z", "M64 86C58 46 80 28 112 28C146 28 162 50 156 86C152 68 144 60 128 60H92C76 60 68 68 64 86Z"] as const;
const long = ["M56 90C50 36 80 18 110 18C140 18 170 36 164 90L168 172C168 182 158 184 152 176H68C62 184 52 182 52 172Z", "M65 84C62 48 84 32 110 32C138 32 158 50 155 84C146 66 130 52 110 46C90 52 74 66 65 84Z"] as const;
const bun = ["M90 20C90 2 130 2 130 20C130 30 122 34 118 34H102C98 34 90 30 90 20ZM62 84C56 40 84 24 110 24C136 24 164 40 158 84Z", "M65 80C64 48 86 34 110 34C136 34 156 48 155 80C140 62 126 54 110 54C94 54 78 62 65 80Z"] as const;
const curls = ["M60 88C44 78 50 54 64 50C60 32 82 20 94 26C102 14 124 14 130 26C146 20 164 34 158 52C172 58 174 78 160 88Z", "M64 80C60 62 72 54 82 58C86 46 102 46 108 56C116 46 132 46 138 58C150 54 160 64 156 80C146 72 136 72 128 74C116 68 104 68 92 74C82 70 74 72 64 80Z"] as const;
const faces = [
  ["#D79A6C", "#C28657", "#2B1730", bob, "#E88FB0", "#D0749A"], ["#B97B4E", "#A36A40", "#2B1730", short, "#6B4A78", "#573A63"],
  ["#E3AE84", "#CF986D", "#5A2E1E", long, "#4A4F57", "#393D44"], ["#8A5636", "#75472B", "#2B1730", curls, "#EADFC8", "#D2C4A6"],
  ["#C98B5F", "#B4784D", "#3A1F18", bun, "#A8566E", "#8F455C"], ["#9E6643", "#8A5636", "#2B1730", short, "#3F5D63", "#32494E"],
] as const;

const pick = (name: string) => [...name.trim().toLowerCase()].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 0) % faces.length;
const build = (n: number): Face => {
  const [skin, neck, hair, [back, front], top, sleeve] = faces[n % faces.length]!;
  return { skin, neck, hair, back, front, top, sleeve };
};
export const faceFor = (name: string): Face => build(name.trim() ? pick(name) : 0);
/** Two people on one screen never look alike. */
export const faceBeside = (name: string, other: string): Face => {
  const mine = name.trim() ? pick(name) : 5, theirs = other.trim() ? pick(other) : 0;
  return build(mine === theirs ? mine + 1 : mine);
};
