import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./navigation-layout.css";
import { ThemeToggle } from "./components/ThemeToggle";
import { ChatAssistant } from "./components/ChatAssistant";
import { PostHogProvider } from "./components/PostHogProvider";
import { getSiteUrl } from "./lib/site-url";

const title = "QScout — Scholarship Finder for Queen's Students";
const description = "Discover scholarships, bursaries, and awards matched to your Queen's University profile. Built for Queen's students.";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title,
  description,
  icons: { icon: "/qscout-icon.png" },
  openGraph: { title, description, url: "/", siteName: "QScout", images: ["/qscout-logo.png"] },
  twitter: { card: "summary_large_image", title, description, images: ["/qscout-logo.png"] }
};

// viewport-fit=cover makes env(safe-area-inset-*) non-zero on notched phones; every fixed/sticky
// bottom element (theme toggle, chat launcher/panel, compare bar, settings save bar) offsets by it.
export const viewport: Viewport = { viewportFit: "cover" };

const themeInitScript = `try{if(localStorage.getItem("qscout-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /></head>
    <body>
      <PostHogProvider>
        {children}
        <ThemeToggle />
        <ChatAssistant />
      </PostHogProvider>
    </body>
  </html>;
}
