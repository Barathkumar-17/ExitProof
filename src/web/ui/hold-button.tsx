"use client";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

const HOLD_MS = 1000;
type Props = { label: string; small?: boolean; disabled?: boolean; onHolding?: (holding: boolean) => void; onDone: () => void };

/** A deliberate press for something that cannot be undone. Assistive technology that can only click presses twice. */
export function HoldButton({ label, small = false, disabled = false, onHolding, onDone }: Props) {
  const [state, setState] = useState<"rest" | "holding" | "short" | "confirm">("rest");
  const [width, setWidth] = useState<number>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined), down = useRef(false), released = useRef(0);

  const release = useCallback(() => {
    if (!down.current) return;
    down.current = false; released.current = Date.now();
    clearTimeout(timer.current);
    onHolding?.(false);
    setState("short");
    timer.current = setTimeout(() => setState("rest"), 2200);
  }, [onHolding]);
  function press() {
    if (disabled || down.current) return;
    down.current = true;
    clearTimeout(timer.current);
    setState("holding");
    onHolding?.(true);
    timer.current = setTimeout(() => { down.current = false; released.current = Date.now(); setState("rest"); onHolding?.(false); onDone(); }, HOLD_MS);
  }
  useEffect(() => {
    const hidden = () => { if (document.hidden) release(); };
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", hidden);
    return () => { clearTimeout(timer.current); window.removeEventListener("blur", release); document.removeEventListener("visibilitychange", hidden); };
  }, [release]);

  const text = state === "holding" ? "Keep holding" : state === "short" ? "Hold it down" : state === "confirm" ? `Press again. ${label}` : label;
  return (
    <button type="button" className={`pill hold ${small ? "small" : ""}`} disabled={disabled} style={{ minWidth: width }} data-holding={state === "holding" || undefined}
      onPointerDown={(e: PointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0) return;
        // Touch keeps sending events here after the finger slides off. Letting go makes sliding off cancel.
        if (e.target instanceof Element && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
        // Shorter words must not shrink the button from under the finger.
        setWidth(e.currentTarget.offsetWidth);
        press();
      }} onPointerUp={release} onPointerLeave={release} onPointerCancel={release} onBlur={release}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!e.repeat) press(); } }} onKeyUp={release}
      onClick={(e) => {
        if (e.detail !== 0 || Date.now() - released.current < 500) return;
        if (state === "confirm") { setState("rest"); onDone(); } else { setState("confirm"); clearTimeout(timer.current); timer.current = setTimeout(() => setState("rest"), 8000); }
      }}>
      <span className="fill" aria-hidden="true" /><span className="relative" aria-live="polite">{text}</span>
    </button>
  );
}
