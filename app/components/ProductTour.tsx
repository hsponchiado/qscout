"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import styles from "./ProductTour.module.css";

export type TourStep = { target: string; title: string; body: string };
// `autoStart` defaults to true; pass false to suppress the first-visit auto-open (e.g. when the page
// was deep-linked into and is already doing its own scroll/highlight work) without disabling the tour.
// `seenOverride`, when defined, is the authoritative "has this account seen the tour" signal and
// replaces the localStorage read for the auto-start decision (true skips auto-start; false forces it
// even if a stale localStorage entry from a previous account in this browser says "seen"). Leave it
// undefined for today's browser-only localStorage behavior (e.g. a signed-out visitor).
// `onSeenChange`, when provided, fires alongside the existing localStorage write in `finish()` --
// i.e. only when the tour is actually being marked seen -- so a caller can persist that to an account.
type ProductTourProps = { steps: TourStep[]; storageKey: string; autoStart?: boolean; seenOverride?: boolean; onSeenChange?: () => void };

const SPOTLIGHT_PADDING = 6;
const TOOLTIP_GAP = 12;
// First-paint guess only -- replaced by the real measured size in useLayoutEffect below.
const TOOLTIP_INITIAL_SIZE = { width: 320, height: 200 };
const VIEWPORT_MARGIN = 16;
// Some targets (e.g. CardNav, a dynamic({ssr:false}) import) can still be resolving on a first load.
const TARGET_RETRIES = 3;
const TARGET_RETRY_DELAY = 200;
const TITLE_ID = "qscout-tour-title";
const BODY_ID = "qscout-tour-body";
const STEP_COUNT_ID = "qscout-tour-step-count";

export function ProductTour({ steps, storageKey, autoStart = true, seenOverride, onSeenChange }: ProductTourProps) {
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [tooltipSize, setTooltipSize] = useState(TOOLTIP_INITIAL_SIZE);
  const nextButtonRef = useRef<HTMLButtonElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  // Tracks whether the spotlight was ever actually shown this run, so a run that never found any
  // step's target (e.g. a slow-mounting dynamic import racing the auto-start on a fresh account)
  // doesn't get silently marked "seen" -- it should be free to retry on the next page load instead.
  const hasShownStepRef = useRef(false);

  useEffect(() => {
    if (!autoStart) return;
    if (seenOverride === true) return;
    if (seenOverride === false) { setActive(true); return; }
    try {
      if (!localStorage.getItem(storageKey)) setActive(true);
    } catch {
      // localStorage unavailable (e.g. private browsing) -- skip auto-start, "Show me around" still works
    }
  }, [storageKey, autoStart, seenOverride]);

  const finish = (markSeen = true) => {
    setActive(false);
    setStepIndex(0);
    setRect(null);
    if (markSeen) {
      try { localStorage.setItem(storageKey, "true"); } catch { /* best-effort */ }
      onSeenChange?.();
    }
    triggerButtonRef.current?.focus();
  };

  const restart = () => {
    hasShownStepRef.current = false;
    setStepIndex(0);
    setActive(true);
  };

  useEffect(() => {
    if (!active) return;
    const step = steps[stepIndex];
    let retryTimeout: ReturnType<typeof setTimeout> | undefined;
    let rafId: number | undefined;
    let lastRect: DOMRect | null = null;

    const rectsEqual = (a: DOMRect, b: DOMRect) => a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;

    // Poll every frame instead of only on resize/scroll: content elsewhere on the page (e.g. an
    // async banner appearing above the target) can shift the target's position with no resize or
    // scroll event to catch it. Cheap (one getBoundingClientRect per frame) and only runs while a
    // tour step is on screen; only calls setRect when the measurement actually changed.
    const trackPosition = () => {
      const current = document.querySelector<HTMLElement>(`[data-tour-step="${step.target}"]`);
      if (current) {
        const nextRect = current.getBoundingClientRect();
        if (!lastRect || !rectsEqual(lastRect, nextRect)) {
          lastRect = nextRect;
          setRect(nextRect);
          hasShownStepRef.current = true;
        }
      }
      rafId = requestAnimationFrame(trackPosition);
    };

    const attempt = (retriesLeft: number) => {
      const target = document.querySelector<HTMLElement>(`[data-tour-step="${step.target}"]`);
      if (!target) {
        // A lazily-mounted target may simply not be in the DOM yet -- retry before giving up on it.
        if (retriesLeft > 0) {
          retryTimeout = setTimeout(() => attempt(retriesLeft - 1), TARGET_RETRY_DELAY);
          return;
        }
        if (stepIndex < steps.length - 1) {
          setStepIndex((current) => current + 1);
          setRect(null);
        } else finish(hasShownStepRef.current);
        return;
      }

      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" });
      trackPosition();
    };
    attempt(TARGET_RETRIES);

    return () => {
      clearTimeout(retryTimeout);
      if (rafId !== undefined) cancelAnimationFrame(rafId);
    };
    // Depend on primitives, not the `steps` array identity: an inline array literal from a future
    // caller would otherwise re-run this (and re-fire scrollIntoView) on every parent re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, stepIndex, steps[stepIndex]?.target, steps.length]);

  const cardShown = rect !== null;
  useEffect(() => {
    if (!active) return;
    // The card only mounts once the target is measured, so focus again when it appears.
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
  }, [active, stepIndex, cardShown]);

  // Lock page scroll while the tour is open; the overlay already blocks clicks but not wheel/touch.
  useEffect(() => {
    if (!active) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [active]);

  // Measure the real card instead of trusting the constants, before the browser paints.
  // `rect` is a fresh object on every step change, resize, and scroll, so this re-measures whenever
  // the copy or viewport could have changed height; the bail-out keeps it from looping.
  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    if (!active || !rect || !tooltip) return;
    const { offsetWidth: width, offsetHeight: height } = tooltip;
    setTooltipSize((current) => (current.width === width && current.height === height ? current : { width, height }));
  }, [active, rect]);

  // TypeScript can't stop a caller passing `[]`; bail before `step.title` would throw.
  if (steps.length === 0) return null;

  const step = steps[stepIndex];
  const isLastStep = stepIndex === steps.length - 1;

  const tooltipStyle = (() => {
    if (!rect) return undefined;
    const { width, height } = tooltipSize;
    const clamp = (value: number, limit: number) => Math.min(Math.max(value, VIEWPORT_MARGIN), Math.max(VIEWPORT_MARGIN, limit));
    const spaceBelow = window.innerHeight - rect.bottom - TOOLTIP_GAP - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - TOOLTIP_GAP - VIEWPORT_MARGIN;
    const placeBelow = spaceBelow >= height || spaceBelow >= spaceAbove;
    const idealTop = placeBelow ? rect.bottom + TOOLTIP_GAP : rect.top - TOOLTIP_GAP - height;
    return {
      top: clamp(idealTop, window.innerHeight - height - VIEWPORT_MARGIN),
      left: clamp(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - VIEWPORT_MARGIN),
    };
  })();

  // A target inside a modal <dialog> sits in the top layer with everything else inert, so the
  // overlay has to render inside that dialog to be visible and focusable.
  const host = active && rect ? document.querySelector(`[data-tour-step="${step.target}"]`)?.closest<HTMLElement>("dialog[open]") ?? document.body : null;

  return <>
    <button type="button" className={styles.trigger} ref={triggerButtonRef} onClick={restart}>Show me around</button>
    {host && rect && createPortal(
      <div className={styles.overlay} role="dialog" aria-labelledby={`${STEP_COUNT_ID} ${TITLE_ID}`} aria-describedby={BODY_ID}>
        <div className={styles.spotlight} style={{ top: rect.top - SPOTLIGHT_PADDING, left: rect.left - SPOTLIGHT_PADDING, width: rect.width + SPOTLIGHT_PADDING * 2, height: rect.height + SPOTLIGHT_PADDING * 2 }} />
        <div className={styles.tooltip} ref={tooltipRef} style={tooltipStyle}>
          <div className={styles.tooltipHeader}>
            <span className={styles.stepCount} id={STEP_COUNT_ID}>Step {stepIndex + 1} of {steps.length}</span>
            <button type="button" className={styles.close} onClick={() => finish()} aria-label="Close tour"><X size={16} /></button>
          </div>
          <p className={styles.tooltipTitle} id={TITLE_ID}>{step.title}</p>
          <p className={styles.tooltipBody} id={BODY_ID}>{step.body}</p>
          <div className={styles.tooltipActions}>
            {stepIndex > 0 && <button type="button" className={styles.back} onClick={() => setStepIndex((current) => current - 1)}>Back</button>}
            <button type="button" className={styles.next} ref={nextButtonRef} onClick={() => (isLastStep ? finish() : setStepIndex((current) => current + 1))}>{isLastStep ? "Done" : "Next"}</button>
          </div>
        </div>
      </div>,
      host
    )}
  </>;
}
