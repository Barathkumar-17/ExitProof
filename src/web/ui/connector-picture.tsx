import { faceFor } from "./scene/faces";
import { Doorway, Leaver } from "./scene/figures";

type Props = { mark: string; plugged: boolean; working: boolean };
const ink = "#2B1730";

/** A string from the door to a new socket. Loose and dashed until a person approves it. */
export function ConnectorPicture({ mark, plugged, working }: Props) {
  const colour = working ? "#2F4FE0" : plugged ? ink : "#F0A400";
  const line = { fill: "none", stroke: colour, strokeWidth: 7, strokeLinecap: "round" } as const;
  return (
    <div className="relative mx-auto mt-5 aspect-[3/1] w-full max-w-[33rem] [@media(max-height:780px)]:mt-3 [@media(max-height:780px)]:max-w-[24rem]" aria-hidden="true">
      <div className="absolute left-[3%] top-0 h-full aspect-[300/386] [&_svg]:size-full [&_svg]:overflow-visible">
        <Doorway />
        <div className="absolute bottom-[2.4%] left-[20%] w-[60%]"><Leaver face={faceFor("")} mood="calm" eyes={null} /></div>
      </div>
      <svg viewBox="0 0 600 200" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <path {...line} d={`M108 136C190 230 250 100 340 100H${plugged ? 448 : 400}`} strokeDasharray={plugged && !working ? undefined : "4 12"} className={working ? "animate-travel" : ""} />
        <g className="transition-transform duration-300" style={{ transform: `translateX(${plugged ? 52 : 0}px)` }}>
          <path d="M434 90H450M434 110H450" stroke={ink} strokeWidth="7" strokeLinecap="round" />
          <rect x="396" y="76" width="42" height="48" rx="14" fill={ink} />
        </g>
        <rect x="492" y="50" width="100" height="100" rx="32" fill="#FFFFFF" stroke={ink} strokeWidth="9" />
        <text x="542" y="102" dominantBaseline="central" textAnchor="middle" fill={ink} className="font-display text-[48px] font-extrabold">{mark}</text>
      </svg>
    </div>
  );
}
