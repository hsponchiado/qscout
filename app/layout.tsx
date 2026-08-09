import type { Metadata } from "next";
import "./globals.css";
import "./navigation-layout.css";

export const metadata: Metadata = {
  title: "QScout | Scholarships that fit",
  description: "A personalized scholarship and bursary finder for Queen's students."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
