"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import styles from "./ProductTour.module.css";

type TourStep = { target: string; title: string; body: string };

const TOUR_STEPS: TourStep[] = [
  { target: "nav", title: "Get around QScout", body: "This is your navigation — jump to any part of QScout from here." },
  { target: "profile-card", title: "Your scholarship profile", body: "Your saved program, year, and funding preferences live here." },
  { target: "view-scholarships", title: "See your matches", body: "This takes you to your personalized matches, ranked and filterable." },
  { target: "checklist", title: "Prep checklist", body: "A quick-reference checklist of what most Queen's awards ask for." },
  { target: "chat-launcher", title: "Ask a question", body: "Have a question? Ask the QScout assistant anytime." },
];

const STORAGE_KEY = "qscout-tour-seen";
const SPOTLIGHT_PADDING = 6;
const TOOLTIP_GAP = 12;
const TOOLTIP_WIDTH = 320;
const TOOLTIP_ESTIMATED_HEIGHT = 180;
const VIEWPORT_MARGIN = 16;

export function ProductTour() {
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const nextButtonRef = useRef<HTMLButtonElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      if (!localStorage.getItem(STORAGE_KEY)) setActive(true);
    } catch {
      // localStorage unavailable (e.g. private browsing) -- skip auto-start, "Show me around" still works
    }
  }, []);

  const finish = () => {
    setActive(false);
    setStepIndex(0);
    setRect(null);
    try { localStorage.setItem(STORAGE_KEY, "true"); } catch { /* best-effort */ }
    triggerButtonRef.current?.focus();
  };

  const restart = () => {
    setStepIndex(0);
    setActive(true);
  };

  useEffect(() => {
    if (!active) return;
    const step = TOUR_STEPS[stepIndex];
    const target = document.querySelector<HTMLElement>(`[data-tour-step="${step.target}"]`);
    if (!target) {
      if (stepIndex < TOUR_STEPS.length - 1) {
        setStepIndex((current) => current + 1);
        setRect(null);
      } else finish();
      return;
    }

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" });

    const updateRect = () => setRect(target.getBoundingClientRect());
    updateRect();
    const settleTimeout = setTimeout(updateRect, prefersReducedMotion ? 0 : 400);

    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      clearTimeout(settleTimeout);
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [active, stepIndex]);

  useEffect(() => {
    if (!active) return;
    nextButtonRef.current?.focus();
    const getFocusable = () => {
      const tooltip = tooltipRef.current;
      if (!tooltip) return [];
      return Array.from(tooltip.querySelectorAll<HTMLElement>('button, a[href], [tabindex]:not([tabindex="-1"])')).filter((element) => !element.hasAttribute("disabled"));
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active, stepIndex]);

  const step = TOUR_STEPS[stepIndex];
  const isLastStep = stepIndex === TOUR_STEPS.length - 1;

  const tooltipStyle = (() => {
    if (!rect) return undefined;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placeBelow = spaceBelow >= TOOLTIP_ESTIMATED_HEIGHT || spaceBelow >= spaceAbove;
    const idealLeft = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
    const upperBound = Math.max(VIEWPORT_MARGIN, window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_MARGIN);
    const left = Math.min(Math.max(idealLeft, VIEWPORT_MARGIN), upperBound);
    return placeBelow
      ? { top: rect.bottom + TOOLTIP_GAP, left }
      : { bottom: window.innerHeight - rect.top + TOOLTIP_GAP, left };
  })();

  return <>
    <button type="button" className={styles.trigger} ref={triggerButtonRef} onClick={restart}>Show me around</button>
    {active && rect && createPortal(
      <div className={styles.overlay} role="dialog" aria-label={`QScout tour, step ${stepIndex + 1} of ${TOUR_STEPS.length}`}>
        <div className={styles.blocker} />
        <div className={styles.spotlight} style={{ top: rect.top - SPOTLIGHT_PADDING, left: rect.left - SPOTLIGHT_PADDING, width: rect.width + SPOTLIGHT_PADDING * 2, height: rect.height + SPOTLIGHT_PADDING * 2 }} />
        <div className={styles.tooltip} ref={tooltipRef} style={tooltipStyle}>
          <div className={styles.tooltipHeader}>
            <span className={styles.stepCount}>Step {stepIndex + 1} of {TOUR_STEPS.length}</span>
            <button type="button" className={styles.close} onClick={finish} aria-label="Close tour"><X size={16} /></button>
          </div>
          <p className={styles.tooltipTitle}>{step.title}</p>
          <p className={styles.tooltipBody}>{step.body}</p>
          <div className={styles.tooltipActions}>
            {stepIndex > 0 && <button type="button" className={styles.back} onClick={() => setStepIndex((current) => current - 1)}>Back</button>}
            <button type="button" className={styles.next} ref={nextButtonRef} onClick={() => (isLastStep ? finish() : setStepIndex((current) => current + 1))}>{isLastStep ? "Done" : "Next"}</button>
          </div>
        </div>
      </div>,
      document.body
    )}
  </>;
}
