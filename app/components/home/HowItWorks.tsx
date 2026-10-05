import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import styles from "./home.module.css";

const STEPS = [
  { n: "01", title: "TELL QSCOUT ABOUT YOU", body: "Program, year, funding circumstances, and the criteria scholarships actually ask about." },
  { n: "02", title: "QSCOUT CHECKS THE FINE PRINT", body: "Your answers are compared against each award’s published Queen’s requirements." },
  { n: "03", title: "YOU DECIDE WHAT’S WORTH IT", body: "Strong matches, awards that need a look, and what to do next." },
] as const;

export function HowItWorks({ totalRoutes, strongCount, loading = false }: { totalRoutes: number; strongCount: number; loading?: boolean }) {
  const pipeline = [
    "YOU",
    `${totalRoutes} FUNDING ROUTES`,
    `${strongCount} STRONG ${strongCount === 1 ? "MATCH" : "MATCHES"}`,
  ];

  return (
    <section aria-labelledby="home-how-title">
      <h2 className={styles.label} id="home-how-title">How QScout works</h2>
      <div className={styles.howGrid}>
        {STEPS.map((step) => (
          <div key={step.n} className={styles.howStep}>
            <span className={styles.howNumeral}>{step.n}</span>
            <p className={styles.howStepTitle}>{step.title}</p>
            <p className={styles.howStepBody}>{step.body}</p>
          </div>
        ))}
      </div>
      {!loading && (
        <div className={styles.pipeline} aria-hidden="true">
          {pipeline.map((item, index) => (
            <span key={item} className={styles.pipelineItem}>
              {index > 0 && <ArrowRight size={12} className={styles.pipelineArrow} aria-hidden="true" />}
              {item}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

const FINAL_CTA_PHRASES = [
  "You’ve already done the hard part.",
  "You’re closer than you think.",
  "Your story is worth funding.",
  "Don’t count yourself out before you apply.",
  "Small applications add up.",
  "The money’s out there. Go get it.",
] as const;

export function FinalCta({ strongCount, reviewCount }: { strongCount: number; reviewCount: number }) {
  const [phrase, setPhrase] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setPhrase((i) => (i + 1) % FINAL_CTA_PHRASES.length), 15000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <section className={styles.finalCta} aria-labelledby="home-final-cta-title">
      {/* Every phrase sits in the same grid cell so the tallest one reserves the height and nothing below jumps. */}
      <h2 className={styles.finalCtaHeading} id="home-final-cta-title">
        {FINAL_CTA_PHRASES.map((text, index) => (
          <span key={text} className={styles.finalCtaPhrase} data-active={index === phrase} aria-hidden={index !== phrase}>
            {text}
          </span>
        ))}
      </h2>
      <p className={styles.finalCtaSub}>QScout checked the catalogue. Now see what’s worth your time.</p>
      <p className={styles.finalCtaMeta}>{`${strongCount} strong ${strongCount === 1 ? "match" : "matches"} · ${reviewCount} to review`}</p>
      <Link className={styles.primaryCta} href="/scholarships">Explore my scholarships<ArrowRight size={16} aria-hidden="true" /></Link>
    </section>
  );
}
