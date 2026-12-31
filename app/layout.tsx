import type { ReactNode } from "react";
import "./globals.css";
export const metadata = { title: "ExitProof", description: "Proof that access is gone." };
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
