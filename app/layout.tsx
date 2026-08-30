import type { Metadata } from "next";
import "./globals.css";
import "./navigation-layout.css";
import { ThemeToggle } from "./components/ThemeToggle";
import { ChatAssistant } from "./components/ChatAssistant";
import { PostHogProvider } from "./components/PostHogProvider";

export const metadata: Metadata = {
  title: "QScout",
  description: "A personalized scholarship and bursary finder for Queen's students.",
  icons: { icon: "/qscout-icon.png" }
};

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
