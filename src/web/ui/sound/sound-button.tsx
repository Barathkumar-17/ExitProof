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
      {/* One string: loose when sound is on, straight and still when it is off. */}
      <svg viewBox="0 0 32 32" aria-hidden="true" className="size-7" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="3.4">
        <path d={on ? "M4 16C8 4 12 4 16 16S24 28 28 16" : "M4 16H28"} />
        {!on && <path d="M9 25L23 7" />}
      </svg>
    </button>
  );
}
