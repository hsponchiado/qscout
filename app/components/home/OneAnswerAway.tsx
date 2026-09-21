"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CircleHelp, Diamond, TriangleAlert } from "lucide-react";
import type { EvaluationStatus } from "../../lib/scholarships-data";
import { answerOutcome, type QuestionCard } from "../../lib/home-actions";
import { StatusBadge } from "./RecommendedCards";
import styles from "./home.module.css";

type Props = {
  queue: QuestionCard[];
  oneAwayCount: number;
  statusOf: (awardId: string) => EvaluationStatus;
  unresolvedOf: (awardId: string) => number;
  onAnswer: (awardId: string, questionId: string, value: string) => void;
  fallback: { title: string; href: string }[];
};

const TONE_ICON = { match: Check, review: TriangleAlert, "not-eligible": CircleHelp } as const;

export function OneAnswerAway({ queue, oneAwayCount, statusOf, unresolvedOf, onAnswer, fallback }: Props) {
  const [index, setIndex] = useState(0);
  // Keyed by queue index rather than award id -- the queue is a fixed snapshot, so an index never
  // moves to a different award mid-session.
  const [answered, setAnswered] = useState<Record<number, { before: EvaluationStatus }>>({});
  const outcomeRef = useRef<HTMLParagraphElement>(null);
  const card = queue[index];
  const current = card ? answered[index] : undefined;

  // Move focus to the just-revealed outcome so keyboard/screen-reader users land on the result.
  useEffect(() => {
    if (current) outcomeRef.current?.focus();
  }, [current]);

  if (oneAwayCount === 0) return null;

  const answeredCount = Object.keys(answered).length;
  const remaining = queue.length - answeredCount;
  const hasNext = index < queue.length - 1;
  const toneClass = { match: styles.awayToneGreen, review: styles.awayToneGold, "not-eligible": styles.awayToneMuted };

  const handleAnswer = (value: string) => {
    if (!card) return;
    // Read status BEFORE the write; the after-state comes from the live statusOf during render,
    // once catalogueAnswers (and therefore the recomputed evaluation) has actually updated.
    const before = statusOf(card.awardId);
    onAnswer(card.awardId, card.questionId, value);
    setAnswered((prev) => ({ ...prev, [index]: { before } }));
  };

  return (
    <section className={styles.awayPanel} id="one-answer" aria-labelledby="home-away-title">
      <div className={styles.sectionHead}>
        <h2 className={`${styles.label} ${styles.awayTitle}`} id="home-away-title">
          <Diamond size={13} aria-hidden="true" /> One answer away
        </h2>
        <span className={styles.label}>{oneAwayCount} awards</span>
      </div>
      <p className={styles.awayLede}>{`${oneAwayCount} ${oneAwayCount === 1 ? "award is" : "awards are"} one or two answers from a clearer result.`}</p>
      <p className={styles.awaySub}>Answer here and QScout re-checks the award instantly. Your answer stays on this device.</p>

      {queue.length === 0 && (
        <div className={styles.awayFallback}>
          {fallback.map((row) => (
            <Link key={row.href} className={styles.awayFallbackRow} href={row.href}>
              <span>{row.title}</span>
              <span className={styles.awayFallbackCta}>Check eligibility<ArrowRight size={14} aria-hidden="true" /></span>
            </Link>
          ))}
        </div>
      )}

      {card && (
        <div className={styles.awayCard}>
          <p className={`${styles.label} ${styles.awayFor}`}>{`FOR · ${card.title.toUpperCase()}`}</p>
          <p className={styles.awayQuestion}>{card.label}</p>
          <p className={styles.evidence}>{`Published wording: “${card.evidence}”`}</p>

          {!current ? (
            <div className={styles.awayOptions} role="group" aria-label={card.label}>
              {card.options.map((option) => (
                <button key={option.value} type="button" className={styles.awayOption} onClick={() => handleAnswer(option.value)}>
                  {option.label}
                </button>
              ))}
            </div>
          ) : (() => {
            const outcome = answerOutcome(current.before, statusOf(card.awardId), unresolvedOf(card.awardId));
            const Icon = TONE_ICON[outcome.tone];
            return (
              <div key={index} className={styles.awayOutcomeWrap}>
                <div className={styles.awayOutcome} aria-live="polite">
                  <p ref={outcomeRef} tabIndex={-1} className={`${styles.awayOutcomeText} ${toneClass[outcome.tone]}`}>
                    <Icon size={16} aria-hidden="true" />{outcome.text}
                  </p>
                  {outcome.tone === "match" && (
                    <p className={styles.awayOutcomeMore}>
                      <StatusBadge status="match" />
                      <Link className={styles.inlineLink} href={`/scholarships?highlight=${encodeURIComponent(card.awardId)}&highlightKind=catalogue`}>See it in your matches →</Link>
                    </p>
                  )}
                </div>
                <div className={styles.awayActions}>
                  {hasNext
                    ? <button type="button" className={styles.awayNext} onClick={() => setIndex((i) => i + 1)}>Next question<ArrowRight size={14} aria-hidden="true" /></button>
                    : <p className={styles.awayDone}>That’s every single-answer check for now. <Link className={styles.inlineLink} href="/scholarships?view=review">Review the rest →</Link></p>}
                  <Link className={styles.awayFullCheck} href={`/eligibility?kind=catalogue&id=${encodeURIComponent(card.awardId)}`}>Open full check</Link>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {queue.length > 0 && (
        <div className={styles.awayProgress}>
          <p className={styles.awayProgressText}>{`${answeredCount} answered here · ${remaining} left in this queue`}</p>
          <div className={styles.awayProgressTrack} role="progressbar" aria-valuenow={answeredCount} aria-valuemin={0} aria-valuemax={queue.length}>
            <div className={styles.awayProgressFill} style={{ width: `${(answeredCount / queue.length) * 100}%` }} />
          </div>
        </div>
      )}
    </section>
  );
}
