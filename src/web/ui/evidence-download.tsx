"use client";
import { useState } from "react";
import { z } from "zod";
import { panel, secondaryButton } from "./styles";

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

export function EvidenceDownload({ caseId, mode }: { caseId: string; mode: ExportMode }) {
  const [state, setState] = useState<"ready" | "working" | "failed">("ready");
  if (mode === "fixture") return <p className="text-muted print:hidden">Evidence exports require database mode.</p>;
  const download = async () => {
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
    <section aria-labelledby="evidence-heading" className={`${panel} space-y-3 p-5 print:hidden`}>
      <h2 id="evidence-heading">Case evidence</h2>
      <p className="max-w-prose text-muted">The JSON file includes the plan, approval, action history, checks and gaps.</p>
      {mode === "signed"
        ? <p className="max-w-prose">Verify the Ed25519 signature offline with a trusted public key. It detects changes to the export. It cannot prove that service data was accurate or that access stayed closed.</p>
        : <p className="max-w-prose">Unsigned export. No signing key is configured. You cannot verify the source of this file or rule out edits.</p>}
      <button className={secondaryButton} type="button" disabled={state === "working"} onClick={download}>
        {state === "working" ? "Preparing evidence…" : `Download ${mode} JSON`}
      </button>
      {state === "failed" && <p role="alert">Could not export evidence. Refresh the report and try again.</p>}
    </section>
  );
}
