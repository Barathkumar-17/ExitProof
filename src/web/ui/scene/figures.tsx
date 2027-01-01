// The drawn parts of the scene. Flat shapes only.
import { useId, type Ref } from "react";
import type { Face } from "./faces";

export type Mood = "calm" | "serious" | "sad";
const mouths: Record<Mood, string> = { calm: "M95 105C102 115 118 115 125 105", serious: "M100 110H120", sad: "M98 112C105 106 115 106 122 112" };
const ink = "#2B1730";

export function Leaver({ face, mood, eyes }: { face: Face; mood: Mood; eyes: Ref<SVGGElement> }) {
  return (
    <svg viewBox="0 0 220 320" aria-hidden="true">
      <path d="M88 262V310M132 262V310" stroke={ink} strokeWidth="20" strokeLinecap="round" />
      <path d={face.back} fill={face.hair} />
      <path d="M60 184C44 200 40 218 42 240" fill="none" stroke={face.sleeve} strokeWidth="24" strokeLinecap="round" /><circle cx="42" cy="244" r="12" fill={face.skin} />
      <g className="arm"><path d="M160 184C176 200 180 218 178 240" fill="none" stroke={face.sleeve} strokeWidth="24" strokeLinecap="round" /><circle cx="178" cy="244" r="12" fill={face.skin} /></g>
      <path d="M54 252V196C54 158 78 140 110 140C142 140 166 158 166 196V252C166 266 158 274 144 274H76C62 274 54 266 54 252Z" fill={face.top} />
      <path d="M82 148V214M138 148V214" stroke={ink} strokeWidth="11" strokeLinecap="round" />
      <rect x="96" y="112" width="28" height="40" rx="14" fill={face.neck} /><circle cx="110" cy="82" r="44" fill={face.skin} /><path d={face.front} fill={face.hair} />
      <g ref={eyes}><g className="lid"><circle cx="93" cy="90" r="5" fill={ink} /><circle cx="127" cy="90" r="5" fill={ink} /></g></g>
      <path d={mouths[mood]} fill="none" stroke={ink} strokeWidth="4.5" strokeLinecap="round" />
      <g className="rear"><circle cx="110" cy="80" r="47" fill={face.hair} /><path d={face.back} fill={face.hair} /><rect x="72" y="150" width="76" height="92" rx="24" fill={ink} /><path d="M88 206H132" stroke="#DCE9CC" strokeWidth="7" strokeLinecap="round" /></g>
    </svg>
  );
}

export function Successor({ face }: { face: Face }) {
  return (
    <svg viewBox="0 0 220 236" aria-hidden="true">
      <path d={face.back} fill={face.hair} /><path d="M46 236V200C46 160 72 142 110 142C148 142 174 160 174 200V236Z" fill={face.top} />
      <rect x="96" y="112" width="28" height="44" rx="14" fill={face.neck} /><circle cx="110" cy="82" r="44" fill={face.skin} /><path d={face.front} fill={face.hair} />
      <g className="lid"><circle cx="94" cy="88" r="5" fill={ink} /><circle cx="126" cy="88" r="5" fill={ink} /></g>
      <path d="M97 104C104 112 116 112 123 104" fill="none" stroke={ink} strokeWidth="4.5" strokeLinecap="round" />
    </svg>
  );
}

export function Doorway() {
  return (
    <svg viewBox="0 0 300 386" aria-hidden="true">
      <path d="M14 382V150A136 136 0 0 1 286 150V382Z" fill={ink} /><path d="M28 382V150A122 122 0 0 1 272 150V382Z" fill="#FFFFFF" />
      <path d="M-26 380H326" stroke={ink} strokeWidth="12" strokeLinecap="round" />
    </svg>
  );
}

/** closed: 0 is open, 1 is shut. It is green, with a tick, only when everything is proven closed. */
export function DoorLeaf({ closed, proven }: { closed: number; proven: boolean }) {
  const arch = useId();
  return (
    <div className="leafbox">
      <svg viewBox="0 0 300 386" aria-hidden="true">
        <defs><clipPath id={arch}><path d="M27 374V150A123 123 0 0 1 273 150V374Z" /></clipPath></defs>
        <g clipPath={`url(#${arch})`}><g className="leaf" style={{ transform: `scaleX(${closed})` }}>
          <path d="M27 376V20H273V376Z" fill={proven ? "#1B7A43" : "#C5D4B4"} />
          {closed < 1 && <path d="M273 20V376" stroke={ink} strokeWidth="8" />}
          <circle cx="244" cy="236" r="10" fill={proven ? "#FFFFFF" : ink} />
        </g></g>
        {proven && <path className="tick" d="M98 206L136 244L206 168" fill="none" stroke="#FFFFFF" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    </div>
  );
}
