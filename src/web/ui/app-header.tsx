import Link from "next/link";
import type { ReactNode } from "react";

type Props = { sampleData: boolean; liveServices: boolean; account: ReactNode };

export function AppHeader({ sampleData, liveServices, account }: Props) {
  const mode = sampleData ? "Sample data" : liveServices ? "Live services" : "Simulated services";
  return (
    <header className="border-b border-line bg-surface print:hidden">
      <div className="mx-auto flex min-h-16 max-w-[1120px] flex-wrap items-center gap-x-8 gap-y-1 px-4 py-2 sm:px-6">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2.5 text-xl font-bold tracking-tight">
          <svg aria-hidden="true" viewBox="0 0 28 28" className="size-7" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5">
            <rect width="28" height="28" rx="7" className="fill-action" />
            <path d="M16 7H8.5v14H16" stroke="#fff" /><path d="M13.5 14.2l3 3 5.5-6.4" stroke="#fff" />
          </svg>
          ExitProof
        </Link>
        <nav aria-label="Main">
          <Link href="/" className="inline-flex min-h-11 items-center font-medium text-muted hover:text-ink">Offboardings</Link>
        </nav>
        <div className="ml-auto flex items-center gap-4 text-sm text-muted">
          <span className={liveServices && !sampleData ? "font-semibold text-open" : ""}>{mode}</span>
          {account}
        </div>
      </div>
    </header>
  );
}
