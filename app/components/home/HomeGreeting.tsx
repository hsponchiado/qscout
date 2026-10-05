"use client";

import localFont from "next/font/local";
import dynamic from "next/dynamic";
import styles from "./home.module.css";

// three.js only loads in the browser; the flat glyph holds the spot until it does.
const ShiningStar = dynamic(() => import("./ShiningStar"), {
  ssr: false,
  loading: () => <span className={styles.sparkleFallback}>✦</span>,
});

const sourceSerif = localFont({
  src: "../../../public/fonts/source-serif-4-semibold.woff2",
  weight: "600",
  style: "normal",
  display: "swap",
  fallback: ["Georgia", "serif"],
});

export function HomeGreeting({ greeting, name }: { greeting: string; name: string }) {
  return (
    <div className={`${sourceSerif.className} ${styles.greeting}`}>
      <span>{greeting},</span>
      <span className={styles.greetingName}>
        {name}. <span className={styles.greetingSparkle}><ShiningStar /></span>
      </span>
    </div>
  );
}
