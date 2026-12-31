import { ClerkProvider, UserButton } from "@clerk/nextjs";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import { AppHeader } from "../src/web/ui/app-header";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", axes: ["opsz"] });
export const metadata = { title: { default: "ExitProof", template: "%s | ExitProof" }, description: "Proof that access is gone." };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  const clerk = process.env.AUTH_MODE === "clerk";
  const page = (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded-lg focus:bg-surface focus:p-3">Skip to content</a>
      <AppHeader
        sampleData={process.env.DATA_MODE === "fixture"}
        liveServices={process.env.PROVIDER_MODE === "live"}
        account={clerk ? <UserButton /> : <span className="text-sm text-muted">Local admin</span>}
      />
      <main id="main" className="mx-auto w-full max-w-[1120px] px-4 pb-24 pt-8 sm:px-6 sm:pt-10">{children}</main>
    </>
  );
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans antialiased">{clerk ? <ClerkProvider signInUrl="/sign-in">{page}</ClerkProvider> : page}</body>
    </html>
  );
}
