"use client";
import { useEffect, useState } from "react";
import type { Explained } from "../../ai/explain";
import { fixedText } from "../../ai/fallback";
import type { Facts } from "../../ai/facts";
import { panel } from "./styles";

type Props = { facts: Facts; request: (facts: Facts) => Promise<Explained> };

/** Shows the fixed text at once. An AI explanation replaces it only if one arrives for these facts. */
export function Explanation({ facts, request }: Props) {
  const key = JSON.stringify(facts);
  const [answer, setAnswer] = useState<{ key: string; text: string } | null>(null);

  useEffect(() => {
    let current = true;
    request(JSON.parse(key) as Facts).then(
      (result) => { if (current && result.source === "ai") setAnswer({ key, text: result.text }); },
      () => undefined,
    );
    return () => { current = false; };
  }, [key, request]);

  const ai = answer?.key === key ? answer.text : null;
  return (
    <aside className={`${panel} max-w-3xl px-4 py-3`} aria-live="polite">
      <p className="text-sm font-semibold text-muted">{ai ? "AI explanation" : "Summary"}</p>
      <p className="mt-1">{ai ?? fixedText(facts)}</p>
    </aside>
  );
}
