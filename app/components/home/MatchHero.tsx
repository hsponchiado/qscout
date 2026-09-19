"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ActionRow } from "../../lib/home-actions";
import styles from "./home.module.css";

type Props = {
  greeting: string;
  name: string;
  program: string;
  year: string;
  status: "loading" | "ready" | "offline";
  strongCount: number;
  reviewCount: number;
  oneAwayCount: number;
  savedCount: number;
  totalRoutes: number;
  catalogueUpdated: string | null;
  newMatches: ActionRow[];
  hasQuestion: boolean;
};

const COUNT_UP_MS = 700;

export function MatchHero({ greeting, name, program, year, status, strongCount, reviewCount, oneAwayCount, savedCount, totalRoutes, catalogueUpdated, newMatches, hasQuestion }: Props) {
  // null = render the real count. The count-up only ever overrides it while a frame is running.
  const [shown, setShown] = useState<number | null>(null);
  const countedRef = useRef(false);

  useEffect(() => {
    if (status !== "ready" || strongCount === 0 || countedRef.current) return;
    countedRef.current = true;
    // rAF never fires in a hidden tab, so starting there would leave the numeral stuck at 0.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.visibilityState !== "visible") return;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min((now - start) / COUNT_UP_MS, 1);
      if (t === 1) { setShown(null); return; }
      setShown(Math.round(strongCount * (1 - (1 - t) ** 3)));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); setShown(null); };
  }, [status, strongCount]);

  const loading = status === "loading";
  const hasMatches = !loading && strongCount > 0;
  const profileLabel = program && year ? ` ${program} · Year ${year}` : "";
  const sub = loading
    ? "Comparing your profile with the published Queen’s requirements."
    : status === "offline"
      ? "QScout couldn’t reach the Queen’s catalogue just now, so these counts cover QScout’s featured routes only. Reload to try again."
      : strongCount > 0
        ? `QScout checked ${totalRoutes} funding routes against your${profileLabel} profile.`
        : `${reviewCount} ${reviewCount === 1 ? "opportunity still needs" : "opportunities still need"} review — a few answers could sort them.`;
  const cta = loading
    ? { label: "View my scholarships", href: "/scholarships" }
    : strongCount > 0
      ? { label: `Explore my ${strongCount} ${strongCount === 1 ? "match" : "matches"}`, href: "/scholarships?view=matches" }
      : hasQuestion
        ? { label: "Improve my matches", href: "#one-answer" }
        : { label: "Browse every funding route", href: "/scholarships" };
  const stats = [
    { count: strongCount, label: "Strong matches", href: "/scholarships?view=matches" },
    { count: reviewCount, label: "To review", href: "/scholarships?view=review" },
    ...(oneAwayCount > 0 ? [{ count: oneAwayCount, label: "One answer away", href: "#one-answer" }] : []),
    { count: savedCount, label: "Saved", href: "/scholarships?view=saved" },
  ];
  const receipt: [string, string | number][] = [
    ["Profile scanned", "✓"],
    ["Routes checked", totalRoutes],
    ["Strong matches", strongCount],
    ["To review", reviewCount],
    ...(catalogueUpdated ? [["Catalogue updated", catalogueUpdated] as [string, string]] : []),
  ];

  return (
    <section className={styles.hero} aria-labelledby="home-hero-title">
      <div className={styles.heroMain}>
        <p className={styles.eyebrow}>{`${greeting.toUpperCase()}, ${name.toUpperCase()}`} <span className={styles.sparkle} aria-hidden="true">✦</span></p>
        <h1 className={styles.heroTitle} id="home-hero-title">
          {hasMatches && <><span className={styles.numeral}>{shown ?? strongCount}</span>{" "}</>}
          <span className={hasMatches || loading ? styles.statement : `${styles.statement} ${styles.statementLarge}`}>
            {loading ? "Checking your funding routes…" : hasMatches ? (strongCount === 1 ? "scholarship looks promising." : "scholarships look promising.") : "Let’s narrow things down."}
          </span>
        </h1>
        <p className={styles.heroSub}>{sub}</p>
        <div>
          <Link className={styles.primaryCta} href={cta.href} data-tour-step="view-scholarships">
            {cta.label}<ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        {!loading && <p className={styles.stats}>
          {stats.map((stat, index) => <span key={stat.label} className={styles.statItem}>
            {index > 0 && <span className={styles.statSep} aria-hidden="true">·</span>}
            <Link className={styles.stat} href={stat.href}><span className={styles.statNum}>{stat.count}</span> {stat.label}</Link>
          </span>)}
        </p>}
        {newMatches.length > 0 && <p className={styles.newLine}>
          <span className={styles.label}>New since your last visit ✦</span>{" "}
          {newMatches.slice(0, 3).map((row, index) => <span key={row.key}>{index > 0 && ", "}<Link className={styles.inlineLink} href={row.href}>{row.title}</Link></span>)}
          {newMatches.length > 3 && <span className={styles.newMore}> +{newMatches.length - 3} more</span>}
        </p>}
      </div>

      <div className={styles.receipt}>
        <p className={styles.receiptHead}>QScout / Match engine</p>
        <dl aria-label="Match summary">
          {receipt.map(([label, value]) => <div key={label} className={styles.receiptRow}>
            <dt>{label}</dt>
            <dd>{loading ? "—" : value}</dd>
          </div>)}
        </dl>
      </div>
    </section>
  );
}
