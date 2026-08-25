import type { Metadata } from "next";
import "./globals.css";
import "./navigation-layout.css";
import { ThemeToggle } from "./components/ThemeToggle";
import { ChatAssistant } from "./components/ChatAssistant";

export const metadata: Metadata = {
  title: "QScout",
  description: "A personalized scholarship and bursary finder for Queen's students.",
  icons: { icon: "/qscout-logo.png" }
};

const themeInitScript = `try{if(localStorage.getItem("qscout-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /></head>
    <body>
      {children}
      <ThemeToggle />
      <ChatAssistant />
    </body>
  </html>;
}
