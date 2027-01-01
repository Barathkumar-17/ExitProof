"use client";
import { useEffect, useState } from "react";
import { formatTime } from "../view";

/** The viewer's own clock time, or "" where it is the same as UTC. */
export function localTime(iso: string, zone?: string): string {
  const clock = (timeZone?: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso));
  return clock(zone) === clock("UTC") ? "" : clock(zone);
}

/** UTC from the server, then the viewer's time once the browser knows it, so both renders match. */
export function Time({ iso }: { iso: string | null }) {
  const [local, setLocal] = useState("");
  useEffect(() => setLocal(iso ? localTime(iso) : ""), [iso]);
  return <>{formatTime(iso)}{local && ` (${local} your time)`}</>;
}
