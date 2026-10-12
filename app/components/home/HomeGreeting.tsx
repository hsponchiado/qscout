"use client";

import dynamic from "next/dynamic";
import styles from "./home.module.css";
import { sourceSerif } from "../../fonts";

// three.js only loads in the browser; the flat glyph holds the spot until it does.
const ShiningStar = dynamic(() => import("./ShiningStar"), {
  ssr: false,
  loading: () => <span className={styles.sparkleFallback}>✦</span>,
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
