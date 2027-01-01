"use client";
import { useState, type ReactNode } from "react";
import { z } from "zod";

export type ExportMode = "signed" | "unsigned" | "fixture";

// Refuse redirects to sign-in, server errors and unexpected changes of signing mode.
export async function evidenceFile(response: Response, caseId: string, mode: Exclude<ExportMode, "fixture">) {
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/json")) {
    throw new Error("Evidence unavailable");
  }
  const file = await response.blob();
  z.object({
    format: z.literal("exitproof.evidence.v1"),
    algorithm: z.literal(mode === "signed" ? "Ed25519" : "unsigned"),
    payload: z.object({ caseId: z.literal(caseId) }),
  }).parse(JSON.parse(await file.text()));
  return file;
}

/** Ways to keep a copy. Children are other ways, shown beside the download. */
export function EvidenceDownload({ caseId, mode, children }: { caseId: string; mode: ExportMode; children?: ReactNode }) {
  const [state, setState] = useState<"ready" | "working" | "failed">("ready");
  const download = async (mode: Exclude<ExportMode, "fixture">) => {
    setState("working");
    try {
      const response = await fetch(`/api/cases/${encodeURIComponent(caseId)}/evidence`, { cache: "no-store" });
      const file = await evidenceFile(response, caseId, mode);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `exitproof-${caseId}-${mode}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setState("ready");
    } catch {
      setState("failed");
    }
  };
  return (
    <section aria-labelledby="evidence-heading" className="space-y-3 text-center print:hidden">
      <h2 id="evidence-heading">Keep a copy</h2>
      <p className="mx-auto max-w-prose text-muted">{mode === "fixture" ? "Sample data can be printed, not downloaded."
        : mode === "signed" ? "The JSON file holds the plan, approval, history, checks and gaps. Check its Ed25519 signature offline with a trusted public key to spot changes. It cannot prove the services told the truth or that access stayed closed."
        : "The JSON file holds the plan, approval, history, checks and gaps. Unsigned export: no signing key is set up, so you cannot verify where it came from or rule out edits."}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {mode !== "fixture" && <button className="pill small" type="button" aria-disabled={state === "working"} onClick={() => { if (state !== "working") void download(mode); }}>
          {state === "working" ? "Getting the file" : `Download ${mode} JSON`}
        </button>}
        {children}
      </div>
      {state === "failed" && <p role="alert" className="font-bold text-open">The file did not download. Close this, reload the page and try again.</p>}
    </section>
  );
}
