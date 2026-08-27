"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import type { CatalogueAward } from "../lib/catalogue-matching";
import { scholarships as staticScholarships } from "../lib/scholarships-data";
import { buildTeaserCards, pickRandomTeaserCards, type TeaserCard } from "../lib/teaser-cards";
import Logo from "./Logo";
import styles from "./ScholarshipTeaser.module.css";

const CARD_COUNT = 7;
const DRAG_THRESHOLD = 60;

type ScholarshipTeaserProps = {
  onCreateAccount: () => void;
  onSignIn: () => void;
};

export function ScholarshipTeaser({ onCreateAccount, onSignIn }: ScholarshipTeaserProps) {
  const [cards, setCards] = useState<TeaserCard[]>(() =>
    pickRandomTeaserCards(buildTeaserCards(staticScholarships, []), CARD_COUNT)
  );
  const [index, setIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const dragStartX = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/scholarships")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { scholarships?: CatalogueAward[] } | null) => {
        if (cancelled || !data?.scholarships?.length) return;
        setCards(pickRandomTeaserCards(buildTeaserCards(staticScholarships, data.scholarships), CARD_COUNT));
        setIndex(0);
      })
      .catch(() => {
        // Live catalogue unavailable -- keep showing the static-only cards already on screen.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(query.matches);
    const update = () => setPrefersReducedMotion(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const goTo = (nextIndex: number) => {
    setIndex(Math.min(Math.max(nextIndex, 0), cards.length - 1));
  };

  const onPointerDown = (event: PointerEvent) => {
    dragStartX.current = event.clientX;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (dragStartX.current === null) return;
    setDragOffset(event.clientX - dragStartX.current);
  };

  const endDrag = () => {
    if (dragStartX.current === null) return;
    if (dragOffset < -DRAG_THRESHOLD) goTo(index + 1);
    else if (dragOffset > DRAG_THRESHOLD) goTo(index - 1);
    dragStartX.current = null;
    setDragOffset(0);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") goTo(index + 1);
    else if (event.key === "ArrowLeft") goTo(index - 1);
  };

  if (cards.length === 0) return null;
  const card = cards[index];
  const isDragging = dragStartX.current !== null;

  return (
    <main className={styles.page}>
      <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>
      <section className={styles.card}>
        <div className={styles.brand}><Logo /></div>
        <p className={styles.eyebrow}>BUILT FOR QUEEN’S STUDENTS</p>
        <h1>See what’s out there.</h1>
        <p className={styles.intro}>A few of the scholarships and bursaries currently published for Queen’s students. Browse a few, then create an account to see which ones fit you.</p>

        <div
          className={styles.carousel}
          tabIndex={0}
          role="group"
          aria-roledescription="carousel"
          aria-label={`Sample scholarship ${index + 1} of ${cards.length}`}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerLeave={endDrag}
        >
          <button type="button" className={styles.arrow} onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Previous scholarship">
            <ArrowLeft size={18} />
          </button>
          <div
            className={styles.cardFace}
            aria-live="polite"
            style={prefersReducedMotion ? undefined : { transform: `translateX(${dragOffset}px)`, transition: isDragging ? "none" : "transform 0.2s ease" }}
          >
            <span className={styles.cardBadge}><Sparkles size={14} />Queen’s financial aid listing</span>
            <h2>{card.title}</h2>
            <p>{card.blurb}</p>
            {card.value && <span className={styles.cardValue}>{card.value}</span>}
          </div>
          <button type="button" className={styles.arrow} onClick={() => goTo(index + 1)} disabled={index === cards.length - 1} aria-label="Next scholarship">
            <ArrowRight size={18} />
          </button>
        </div>

        <div className={styles.dots}>
          {cards.map((_, dotIndex) => (
            <button
              key={dotIndex}
              type="button"
              className={dotIndex === index ? styles.dotActive : styles.dot}
              onClick={() => goTo(dotIndex)}
              aria-label={`Go to scholarship ${dotIndex + 1}`}
              aria-current={dotIndex === index}
            />
          ))}
        </div>

        <button type="button" className={styles.submit} onClick={onCreateAccount}>
          Create an account to continue <ArrowRight size={17} />
        </button>
        <p className={styles.switch}>Already have an account? <button type="button" onClick={onSignIn}>Sign in</button></p>
      </section>
    </main>
  );
}
