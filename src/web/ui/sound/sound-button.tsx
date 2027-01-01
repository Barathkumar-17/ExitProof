"use client";
import { useEffect, useSyncExternalStore } from "react";
import { player } from "./sound";

/** Turns all sound on or off and remembers it. */
export function SoundButton() {
  const on = useSyncExternalStore(player.subscribe, player.isOn, () => true);
  useEffect(() => {
    player.load();
    document.addEventListener("pointerdown", player.start);
    document.addEventListener("keydown", player.start);
    document.addEventListener("visibilitychange", player.hide);
    // Every control that has no sound of its own.
    const press = (event: MouseEvent) => {
      // A first touch may only grant audio activation when its click is dispatched.
      player.start();
      const control = event.target instanceof Element ? event.target.closest("button, a, summary") : null;
      if (control && !control.closest(".choice, .hold, [aria-disabled='true']")) player.play((i) => i.press());
    };
    document.addEventListener("click", press);
    return () => {
      document.removeEventListener("click", press);
      document.removeEventListener("pointerdown", player.start);
      document.removeEventListener("keydown", player.start);
      document.removeEventListener("visibilitychange", player.hide);
      player.stop();
    };
  }, []);
  return (
    <button type="button" aria-pressed={on} aria-label="Sound" title={on ? "Sound is on" : "Sound is off"} onClick={() => player.set(!on)}
      className="grid size-11 place-items-center rounded-full hover:bg-surface">
      {/* The usual speaker: waves when sound is on, a cross when it is off. */}
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2">
        <path d="M11 5 6 9H3v6h3l5 4z" />
        <path d={on ? "M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" : "m16 9 6 6m0-6-6 6"} />
      </svg>
    </button>
  );
}
