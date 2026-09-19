"use client";

import Link from "next/link";
import { ArrowRight, Check, Diamond, TriangleAlert } from "lucide-react";
import type { EvaluationStatus } from "../../lib/scholarships-data";
import type { HomeAward } from "../../lib/home-actions";
import styles from "./home.module.css";

// Shared by TodaysPick and OneAnswerAway. Status is icon + real text, never colour alone.
export function StatusBadge({ status, oneAway = false }: { status: EvaluationStatus; oneAway?: boolean }) {
  if (oneAway) return <span className={`${styles.badge} ${styles.badgeGold}`}><Diamond size={13} aria-hidden="true" />One answer away</span>;
  if (status === "match") return <span className={`${styles.badge} ${styles.badgeGreen}`}><Check size={13} aria-hidden="true" />Strong match</span>;
  return <span className={`${styles.badge} ${styles.badgeGold}`}><TriangleAlert size={13} aria-hidden="true" />Needs review</span>;
}

function detailFor(award: HomeAward) {
  if (award.status === "match") return award.reasons[0] ?? "Your profile aligns with the main requirements.";
  if (award.unresolved === 1) return "1 condition left to check";
  if (award.unresolved > 1) return `${award.unresolved} conditions left to check`;
  return "Needs a manual look at the full details";
}

export function RecommendedCards({ awards }: { awards: HomeAward[] }) {
  if (awards.length === 0) return null;
  return (
    <section aria-labelledby="home-recommended-title">
      <div className={styles.sectionHead}>
        <h2 className={styles.label} id="home-recommended-title">Recommended for you</h2>
        <Link className={styles.headLink} href="/scholarships?view=matches">View all matches →</Link>
      </div>
      <div className={styles.cardRow}>
        {awards.map((award, index) => (
          <Link key={award.key} className={styles.card} href={award.href} style={{ animationDelay: `${index * 40}ms` }}>
            <StatusBadge status={award.status} oneAway={award.status === "review" && award.unresolved > 0 && award.unresolved <= 2} />
            <span className={`${styles.label} ${styles.cardSection}`}>{award.section}</span>
            <span className={styles.cardTitle}>{award.title}</span>
            {award.value && <span className={styles.cardValue}>{award.value}</span>}
            <span className={styles.cardDetail}>{detailFor(award)}</span>
            <span className={styles.cardFoot}>
              {award.status === "match" ? "Why you match" : "Check eligibility"}
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
