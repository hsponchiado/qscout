import type { Metadata } from "next";
import "./globals.css";
import "./navigation-layout.css";

export const metadata: Metadata = {
  title: "QScout | Opportunities that fit",
  description: "A personal opportunity feed for university students."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
