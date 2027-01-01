import Link from "next/link";
import type { ReactNode } from "react";
import { SoundButton } from "./sound/sound-button";
import { HeaderMenu } from "./header-menu";

type Props = { sampleData: boolean; liveServices: boolean; account: ReactNode };

/** No background of its own: the scene runs behind it. */
export function AppHeader({ sampleData, liveServices, account }: Props) {
  const mode = sampleData ? "Sample data" : liveServices ? "Live services" : "Simulated services";
  const modeStyle = liveServices && !sampleData ? "font-bold text-open" : "";
  return (
    <header className="relative z-10 h-[4.5rem] print:hidden">
      <div className="flex h-full items-center px-3 sm:px-8">
        <Link href="/" className="inline-flex min-h-11 items-center rounded-full px-3 font-display text-2xl font-extrabold tracking-tight hover:bg-surface sm:px-4">ExitProof</Link>
        <HeaderMenu mode={<span className={modeStyle}>{mode}</span>} />
        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          <span className={`hidden whitespace-nowrap md:inline ${modeStyle}`}>{mode}</span>
          <SoundButton />
          {account}
        </div>
      </div>
    </header>
  );
}
