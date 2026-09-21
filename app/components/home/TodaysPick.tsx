"use client";

import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import type { HomeAward } from "../../lib/home-actions";
import { StatusBadge } from "./RecommendedCards";
import styles from "./home.module.css";

export function TodaysPick({ award }: { award: HomeAward }) {
  return (
    <section className={styles.pick} aria-labelledby="home-pick-title">
      <div className={styles.pickBody}>
        <div className={styles.pickMain}>
          <h2 className={styles.label} id="home-pick-title">QScout pick · Today</h2>
          <StatusBadge status={award.status} />
          <p className={`${styles.label} ${styles.pickSection}`}>{award.section}</p>
          <p className={styles.pickTitle}>{award.title}</p>
          {award.value && <p className={styles.pickValue}>{award.value}</p>}
          <div className={styles.pickActions}>
            <Link className={styles.primaryCta} href={award.href}>See why you match →</Link>
            {award.sourceUrl && (
              <a className={styles.ghostLink} href={award.sourceUrl} target="_blank" rel="noreferrer">
                Official page<ArrowUpRight size={14} aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        <div className={styles.pickWhy}>
          <p className={styles.label}>Why QScout picked this</p>
          <ul className={styles.reasons}>
            {award.reasons.slice(0, 4).map((reason) => (
              <li key={reason}><Check size={14} aria-hidden="true" />{reason}</li>
            ))}
          </ul>
          {award.evidence && <p className={styles.evidence}>Published wording: “{award.evidence}”</p>}
        </div>
      </div>
    </section>
  );
}
