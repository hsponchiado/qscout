import type { Metadata } from "next";
import type { ReactNode } from "react";

// Reached only from a reset email; nothing here is worth indexing.
export const metadata: Metadata = { title: "Reset password | QScout", robots: { index: false, follow: false } };

export default function ResetPasswordLayout({ children }: { children: ReactNode }) {
  return children;
}
