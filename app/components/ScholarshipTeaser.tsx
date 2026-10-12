"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import type { CatalogueAward } from "../lib/catalogue-matching";
import { scholarships as staticScholarships } from "../lib/scholarships-data";
import { buildTeaserCards, pickRandomTeaserCards, type TeaserCard } from "../lib/teaser-cards";
import { DepthCarousel } from "./DepthCarousel";
import Logo from "./Logo";
import styles from "./ScholarshipTeaser.module.css";

const CARD_COUNT = 7;

type ScholarshipTeaserProps = {
  onCreateAccount: () => void;
  onSignIn: () => void;
};

export function ScholarshipTeaser({ onCreateAccount, onSignIn }: ScholarshipTeaserProps) {
  const [cards, setCards] = useState<TeaserCard[]>(() =>
    pickRandomTeaserCards(buildTeaserCards(staticScholarships, []), CARD_COUNT)
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/scholarships")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { scholarships?: CatalogueAward[] } | null) => {
        if (cancelled || !data?.scholarships?.length) return;
        setCards(pickRandomTeaserCards(buildTeaserCards(staticScholarships, data.scholarships), CARD_COUNT));
      })
      .catch(() => {
        // Live catalogue unavailable -- keep showing the static-only cards already on screen.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (cards.length === 0) return null;

  return (
    <main className={styles.page}>
      <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>
      <section className={styles.card}>
        <div className={styles.brand}><Logo /></div>
        <p className={styles.eyebrow}>BUILT FOR QUEEN’S STUDENTS</p>
        <h1>See what’s out there.</h1>
        <p className={styles.intro}>A few of the scholarships and bursaries currently published for Queen’s students. Browse a few, then create an account to see which ones fit you.</p>

        <DepthCarousel
          items={cards}
          cardWidth={320}
          cardHeight={340}
          radius={16}
          depth={180}
          spread={70}
          tilt={16}
          visibleCards={3}
          falloff={0.22}
          blur={5}
          duration={650}
          ariaLabel="Sample scholarships"
          renderItem={(card) => (
            <>
              <span className={styles.cardBadge}><Sparkles size={14} />Scholarship listing</span>
              <h2 className={styles.cardTitle}>{card.title}</h2>
              <p className={styles.cardBlurb}>{card.blurb}</p>
              <dl className={styles.cardFacts}>
                {card.value && <div><dt>Value</dt><dd>{card.value}</dd></div>}
                <div><dt>Deadline</dt><dd>{card.deadline}</dd></div>
                <div><dt>How to apply</dt><dd>{card.applicationType}</dd></div>
              </dl>
              {card.about && <details className={styles.cardAbout}><summary>About this award</summary><p>{card.about}</p></details>}
            </>
          )}
        />

        <button type="button" className={styles.submit} onClick={onCreateAccount}>
          Create an account to continue <ArrowRight size={17} />
        </button>
        <p className={styles.switch}><Link href="/scholarships">Browse scholarships without an account</Link></p>
        <p className={styles.switch}>Already have an account? <button type="button" onClick={onSignIn}>Sign in</button></p>
      </section>
    </main>
  );
}
