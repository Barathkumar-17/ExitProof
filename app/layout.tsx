import { ClerkProvider, UserButton } from "@clerk/nextjs";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { AppHeader } from "../src/web/ui/app-header";
import "./globals.css";

const text = localFont({ src: "./fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2", variable: "--font-text", weight: "200 800" });
const display = localFont({ src: "./fonts/winky-sans-latin-wght-normal.woff2", variable: "--font-winky", weight: "300 900" });
export const metadata = { title: { default: "ExitProof", template: "%s | ExitProof" }, description: "Proof that access is gone." };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  const clerk = process.env.AUTH_MODE === "clerk";
  const page = (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:rounded-2xl focus:bg-surface focus:p-3">Skip to content</a>
      <AppHeader
        sampleData={process.env.DATA_MODE === "fixture"}
        liveServices={process.env.PROVIDER_MODE === "live"}
        account={clerk ? <UserButton /> : <span className="hidden whitespace-nowrap sm:inline md:hidden lg:inline">{process.env.AUTH_MODE === "demo" ? "Public demo" : "Local admin"}</span>}
      />
      <main id="main">{children}</main>
    </>
  );
  return (
    <html lang="en" className={`${text.variable} ${display.variable}`}>
      <body className="font-sans antialiased">{clerk ? <ClerkProvider signInUrl="/sign-in">{page}</ClerkProvider> : page}</body>
    </html>
  );
}
