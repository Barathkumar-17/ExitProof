import Link from "next/link";
import type { ReactNode } from "react";

type Props = { sampleData: boolean; liveServices: boolean; account: ReactNode };

export function AppHeader({ sampleData, liveServices, account }: Props) {
  const mode = sampleData ? "Sample data" : liveServices ? "Live services" : "Simulated services";
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/" className="text-lg font-bold tracking-tight">ExitProof</Link>
        <nav aria-label="Main">
          <Link href="/" className="inline-block py-1 text-sm font-medium text-muted hover:text-ink">Offboardings</Link>
        </nav>
        <div className="ml-auto flex items-center gap-4">
          <span className="rounded border border-line px-2 py-1 text-sm text-muted">{mode}</span>
          {account}
        </div>
      </div>
    </header>
  );
}
