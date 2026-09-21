import localFont from "next/font/local";
import styles from "./home.module.css";

const sourceSerif = localFont({
  src: "../../../public/fonts/source-serif-4-semibold.woff2",
  weight: "600",
  style: "normal",
  display: "swap",
  fallback: ["Georgia", "serif"],
});

export function HomeGreeting({ greeting, name }: { greeting: string; name: string }) {
  return (
    <p className={`${sourceSerif.className} ${styles.greeting}`}>
      <span>{greeting},</span>
      <span className={styles.greetingName}>
        {name}. <span className={styles.greetingSparkle} aria-hidden="true">✦</span>
      </span>
    </p>
  );
}
