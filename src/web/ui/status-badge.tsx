import type { Icon, StatusStyle, Tone } from "../labels";

const tones: Record<Tone, string> = {
  neutral: "bg-ground text-muted",
  info: "bg-info-soft text-action-strong",
  closed: "bg-closed-soft text-closed",
  open: "bg-open-soft text-open",
  unknown: "bg-unknown-soft text-unknown",
};
const paths: Record<Icon, string> = {
  dot: "M8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  progress: "M13.5 8A5.5 5.5 0 1 1 8 2.5",
  check: "M3 8.5l3.2 3.2L13 4.9",
  cross: "M4 4l8 8M12 4l-8 8",
  question: "M5.5 6a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8M8 13v.1",
  pause: "M5.5 3.5v9M10.5 3.5v9",
  clock: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 5v3.2l2 1.3",
};

export function StatusBadge({ status }: { status: StatusStyle }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-semibold ${tones[status.tone]}`}>
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={paths[status.icon]} />
      </svg>
      {status.label}
    </span>
  );
}
