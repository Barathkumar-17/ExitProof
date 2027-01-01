"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

const pages = [["/cases", "Exits"], ["/scans", "Ghost scan"], ["/monitoring", "Watch"], ["/connectors", "Connect"]] as const;

/** Links in a row, or behind one button on phones. */
export function HeaderMenu({ mode }: { mode: ReactNode }) {
  const path = usePathname(), menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const open = menu.current;
      if (!open?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !open.contains(event.target as Node)) open.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, []);
  useEffect(() => { if (menu.current) menu.current.open = false; }, [path]);

  const links = pages.map(([href, name]) => {
    const here = path === href || path.startsWith(`${href}/`);
    return <Link key={href} href={href} aria-current={here ? "page" : undefined} className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 hover:bg-surface max-md:text-lg ${here ? "font-bold" : ""}`}>{name}</Link>;
  });
  return (
    <>
      <nav aria-label="Main" className="hidden md:flex">{links}</nav>
      <details ref={menu} className="order-last md:hidden">
        <summary className="flex min-h-11 list-none items-center rounded-full bg-surface px-5 font-bold [&::-webkit-details-marker]:hidden">Menu</summary>
        <nav aria-label="Main" className="absolute inset-x-3 top-[4.25rem] flex flex-col rounded-3xl border-2 border-ink bg-surface p-3">{links}<p className="px-4 py-2">{mode}</p></nav>
      </details>
    </>
  );
}
