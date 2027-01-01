"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** A large panel over the page. Focus goes in when it opens and back when it closes. */
export function Sheet({ title, onClose, children, proven = false, target }: { title: string; onClose: () => void; children: ReactNode; proven?: boolean; /** Id of the part to open at. */ target?: string }) {
  const dialog = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const [opener] = useState(() => document.activeElement);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    heading.current?.focus({ preventScroll: true });
    if (target) document.getElementById(target)?.scrollIntoView();
    return () => { element?.close(); if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true }); };
  }, [target, opener]);
  return (
    <dialog ref={dialog} className={`sheet ${proven ? "is-proven" : ""}`} aria-labelledby="sheet-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet-body">
        <h2 id="sheet-title" ref={heading} tabIndex={-1}>{title}</h2>
        {children}
      </div>
      <div className="sheet-actions"><button type="button" className="pill small" onClick={onClose}>Close</button></div>
    </dialog>
  );
}
