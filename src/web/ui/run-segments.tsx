/** Decoration only: one segment for each change or item. Always put the counts in words beside it. */
export function Segments({ colours, className = "" }: { colours: string[]; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex h-3 overflow-hidden rounded-full [print-color-adjust:exact] ${colours.length > 40 ? "gap-px" : "gap-1"} ${className}`}>
      {colours.map((colour, index) => <span key={index} className={`min-w-0 flex-1 ${colour}`} />)}
    </div>
  );
}
