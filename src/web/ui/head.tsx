import { faceFor } from "./scene/faces";

const ink = "#2B1730";

/** A small person in a doorway. Decoration only, so always write the name beside it. Without a name it stays empty. */
export function Head({ name, className = "w-14" }: { name: string | null; className?: string }) {
  const face = name === null ? null : faceFor(name);
  return (
    <span aria-hidden="true" className={`flex aspect-[7/9] shrink-0 items-end justify-center overflow-hidden rounded-t-full rounded-b-md border-4 border-ink bg-surface ${className}`}>
      {face ? (
        <svg viewBox="28 -6 164 194" aria-hidden="true" className="block w-full">
          <path d={face.back} fill={face.hair} />
          <path d="M46 236V200C46 160 72 142 110 142C148 142 174 160 174 200V236Z" fill={face.top} />
          <rect x="96" y="112" width="28" height="44" rx="14" fill={face.neck} /><circle cx="110" cy="82" r="44" fill={face.skin} />
          <path d={face.front} fill={face.hair} />
          <circle cx="94" cy="88" r="5.5" fill={ink} /><circle cx="126" cy="88" r="5.5" fill={ink} /><path d="M100 109H120" stroke={ink} strokeWidth="5" strokeLinecap="round" />
        </svg>
      ) : <span className="self-center font-display text-2xl font-extrabold">?</span>}
    </span>
  );
}
