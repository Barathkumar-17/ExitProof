"use client";

import Link from "next/link";
import { StatePage } from "../src/web/ui/scene/state-page";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <StatePage headline="This page got stuck" door={0.5} text="Nothing was changed by opening it. Try again. If it keeps failing, tell the person who set up ExitProof.">
      <button type="button" onClick={retry} className="pill">Try again</button>
      <Link href="/" className="pill soft">Start page</Link>
    </StatePage>
  );
}
