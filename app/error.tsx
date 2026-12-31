"use client";

import Link from "next/link";
import { primaryButton, secondaryButton } from "../src/web/ui/styles";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="max-w-xl">
      <h1>This page did not load</h1>
      <p className="mt-3 text-muted">Something went wrong while opening it. Try again. If it keeps failing, ask the person who set up ExitProof to check it.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={retry} className={primaryButton}>Try again</button>
        <Link href="/" className={secondaryButton}>Go to Offboardings</Link>
      </div>
    </div>
  );
}
