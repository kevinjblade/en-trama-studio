import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/schibsted-grotesk/index.css";
import "./globals.css";
export const metadata: Metadata = {
  title: "En-Trama Studio",
  description: "A local library for references, projects and the links between them.",
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
