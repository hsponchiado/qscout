# Home Dashboard Guided Product Tour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a spotlight-style guided tour to the signed-in home dashboard (`app/page.tsx`) that walks a student through 5 of the page's own elements — nav, the scholarship profile card, the "View my scholarships" button, the requirements checklist, and the chat launcher.

**Architecture:** One new self-contained client component, `ProductTour`, that reads position from real DOM elements tagged with `data-tour-step` attributes and renders a portal-based overlay (dimmed scrim + spotlight cutout + positioned tooltip card). It auto-starts once (tracked in `localStorage`) and exposes a small always-visible "Show me around" trigger to replay it.

**Tech Stack:** React 19 client component, `react-dom`'s `createPortal` (already a transitive dependency of `react-dom`, no new package), CSS Modules matching this repo's existing per-component styling pattern. No new npm dependency.

## Global Constraints

- Home page (`/`) only — no cross-page tour steps, no tour state that survives navigation.
- No new dependency — hand-rolled, not a tour library.
- Styled as a QScout card (dark surface, serif title, `var(--qc-72)` brand-blue accents) — not a generic library look.
- Respect `prefers-reduced-motion`: no smooth `scrollIntoView`, no animated spotlight transition.
- No new `scripts/check-*.mts` — this is pure DOM-interaction behavior with nothing to assert offline; verification is manual (documented in Task 2).
- Auto-starts once per browser (`localStorage` key `qscout-tour-seen`), replayable anytime via a visible trigger regardless of that flag.

---

### Task 1: Build the `ProductTour` component

**Files:**
- Create: `app/components/ProductTour.tsx`
- Create: `app/components/ProductTour.module.css`

**Interfaces:**
- Consumes: nothing from other tasks — reads DOM elements by `data-tour-step="<id>"` attribute, which Task 2 adds to the real page elements. The 5 expected ids, exact strings: `"nav"`, `"profile-card"`, `"view-scholarships"`, `"checklist"`, `"chat-launcher"`.
- Produces: `export function ProductTour(): JSX.Element` — a self-contained component with no props. Task 2 mounts it with `<ProductTour />`.

- [ ] **Step 1: Create `app/components/ProductTour.module.css`**

```css
.trigger{background:transparent;border:0;color:var(--qc-72);cursor:pointer;font:600 12px 'DM Sans';padding:4px 0;text-decoration:underline;transition:opacity .15s ease}
.trigger:hover{opacity:.75}
.trigger:active{opacity:.6}
.overlay{position:fixed;inset:0;z-index:200}
.blocker{position:fixed;inset:0;background:transparent;pointer-events:auto}
.spotlight{position:fixed;border-radius:12px;outline:2px solid var(--qc-72);box-shadow:0 0 0 9999px rgba(11,12,16,.75);pointer-events:auto;transition:top .2s ease,left .2s ease,width .2s ease,height .2s ease}
.tooltip{position:fixed;width:min(320px,calc(100vw - 32px));background:var(--qc-173);backdrop-filter:blur(20px);border:1px solid var(--qc-158);border-radius:16px;box-shadow:0 24px 70px var(--qc-174);padding:16px;display:flex;flex-direction:column;gap:8px}
.tooltipHeader{display:flex;align-items:center;justify-content:space-between;gap:12px}
.stepCount{color:var(--qc-177);font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.close{background:transparent;border:0;color:var(--qc-177);cursor:pointer;display:grid;place-items:center;padding:2px;transition:color .15s ease,transform .1s ease}
.close:hover{color:var(--qc-176)}
.close:active{transform:scale(.9)}
.tooltipTitle{color:var(--qc-176);font-family:Newsreader,serif;font-size:16px;font-weight:600;margin:0}
.tooltipBody{color:var(--qc-183);font-size:13px;line-height:1.45;margin:0}
.tooltipActions{display:flex;gap:8px;justify-content:flex-end;margin-top:4px}
.back{background:transparent;border:1px solid var(--qc-158);border-radius:8px;color:var(--qc-183);cursor:pointer;font:600 12px 'DM Sans';padding:8px 14px;transition:background-color .15s ease,transform .1s ease}
.back:hover{background:var(--qc-179)}
.back:active{transform:scale(.96)}
.next{background:var(--qc-72);border:0;border-radius:8px;color:var(--qc-11);cursor:pointer;font:600 12px 'DM Sans';padding:8px 14px;transition:background-color .15s ease,transform .1s ease}
.next:hover{background:var(--qc-184)}
.next:active{transform:scale(.96)}
@media(prefers-reduced-motion:reduce){.spotlight{transition:none}}
```

This reuses the exact same dark-card tokens (`--qc-173`, `--qc-158`, `--qc-176`, `--qc-183`, `--qc-177`, `--qc-72`, `--qc-184`, `--qc-179`, `--qc-11`, `--qc-174`) already defined in `app/theme.css` and used by `ChatAssistant.module.css` for its panel — no new colors invented.

- [ ] **Step 2: Create `app/components/ProductTour.tsx`**

```tsx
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
      if (stepIndex < TOUR_STEPS.length - 1) setStepIndex((current) => current + 1);
      else finish();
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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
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
    <button type="button" className={styles.trigger} onClick={restart}>Show me around</button>
    {active && rect && createPortal(
      <div className={styles.overlay} role="dialog" aria-label={`QScout tour, step ${stepIndex + 1} of ${TOUR_STEPS.length}`}>
        <div className={styles.blocker} />
        <div className={styles.spotlight} style={{ top: rect.top - SPOTLIGHT_PADDING, left: rect.left - SPOTLIGHT_PADDING, width: rect.width + SPOTLIGHT_PADDING * 2, height: rect.height + SPOTLIGHT_PADDING * 2 }} />
        <div className={styles.tooltip} style={tooltipStyle}>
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
```

Note on the `active && rect && createPortal(...)` mount guard: `active` only ever becomes `true` inside a `useEffect`, which never runs during server-side rendering — so this never attempts to call `createPortal`/`document.body` on the server. No separate `typeof document` check is needed.

- [ ] **Step 3: Verify it compiles and lints**

Run:
```bash
npm run build
npm run lint
```
Expected: clean build, no new TypeScript errors, no new lint errors. (The component isn't mounted anywhere yet, so there's nothing to click through yet — that's Task 2.)

- [ ] **Step 4: Commit**

```bash
git add app/components/ProductTour.tsx app/components/ProductTour.module.css
git commit -m "Add ProductTour component (not yet wired up)"
```

---

### Task 2: Wire the tour into the dashboard

**Files:**
- Modify: `app/components/CardNav.tsx`
- Modify: `app/components/ChatAssistant.tsx`
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: `ProductTour` from Task 1 (`import { ProductTour } from "./components/ProductTour"` — note `app/page.tsx` already imports sibling components the same way, e.g. `import { Onboarding } from "./components/Onboarding"`). Consumes the exact `data-tour-step` id strings Task 1's `TOUR_STEPS` array expects: `"nav"`, `"profile-card"`, `"view-scholarships"`, `"checklist"`, `"chat-launcher"`.
- Produces: nothing consumed by later tasks — this is the last task in the plan.

- [ ] **Step 1: Tag the nav bar**

In `app/components/CardNav.tsx`, find:

```tsx
  return <div className={styles.container}>
```

Replace with:

```tsx
  return <div className={styles.container} data-tour-step="nav">
```

- [ ] **Step 2: Tag the chat launcher**

In `app/components/ChatAssistant.tsx`, find:

```tsx
    <button type="button" className={styles.launcher} ref={launcherRef} onClick={() => setOpen((value) => !value)} aria-label={open ? "Close chat assistant" : "Open chat assistant"}>
```

Replace with:

```tsx
    <button type="button" className={styles.launcher} ref={launcherRef} data-tour-step="chat-launcher" onClick={() => setOpen((value) => !value)} aria-label={open ? "Close chat assistant" : "Open chat assistant"}>
```

- [ ] **Step 3: Tag the profile card, the "View my scholarships" button, and the checklist grid; mount the tour**

In `app/page.tsx`, add the import alongside the existing sibling-component imports:

```tsx
import { Onboarding } from "./components/Onboarding";
import { AuthScreen } from "./components/AuthScreen";
import { ProductTour } from "./components/ProductTour";
```

Find:

```tsx
        <div className="feed-title"><div><h2>Your scholarship dashboard</h2></div></div>

        <section className="scholarship-guide" aria-labelledby="scholarship-guide-title">
          <div className="scholarship-matcher">
```

Replace with:

```tsx
        <div className="feed-title"><div><h2>Your scholarship dashboard</h2></div><ProductTour /></div>

        <section className="scholarship-guide" aria-labelledby="scholarship-guide-title">
          <div className="scholarship-matcher" data-tour-step="profile-card">
```

Find:

```tsx
<button className="scholarship-submit" type="button" onClick={() => router.push("/scholarships")}>View my scholarships <Sparkles size={16} /></button>
```

Replace with:

```tsx
<button className="scholarship-submit" type="button" data-tour-step="view-scholarships" onClick={() => router.push("/scholarships")}>View my scholarships <Sparkles size={16} /></button>
```

Find:

```tsx
          <div className="scholarship-grid">{scholarshipRequirements.map((requirement, index) => <div className="scholarship-requirement" key={requirement.label}><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{requirement.label}</h3><p>{requirement.detail}</p></div></div>)}</div>
```

Replace with:

```tsx
          <div className="scholarship-grid" data-tour-step="checklist">{scholarshipRequirements.map((requirement, index) => <div className="scholarship-requirement" key={requirement.label}><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{requirement.label}</h3><p>{requirement.detail}</p></div></div>)}</div>
```

- [ ] **Step 4: Verify it builds and lints**

Run:
```bash
npm run build
npm run lint
git diff --check
```
Expected: clean build, no new errors or warnings, no whitespace errors.

- [ ] **Step 5: Manual verification**

Sign in with a real account that has already completed onboarding (or complete onboarding fresh — the tour's `qscout-tour-seen` flag is per-browser via `localStorage`, not per-account, so a brand-new signup will also see it auto-start the first time it reaches the dashboard). Then:

1. Clear the flag first to guarantee a clean test: in the browser devtools console, run `localStorage.removeItem("qscout-tour-seen")`, then reload `/`.
2. Confirm the tour auto-starts: the page dims, step 1 spotlights the nav bar, keyboard focus lands on the "Next" button.
3. Step through all 5 steps with Next, confirming each spotlights the correct real element (nav → profile card → "View my scholarships" button → requirements checklist → chat launcher bottom-right) and that the page scrolls each one into view.
4. Confirm Back works from step 2 onward, and that Back is not shown on step 1.
5. On the last step, confirm the button reads "Done" and clicking it closes the tour.
6. Reload the page: confirm the tour does **not** auto-start again.
7. Click "Show me around" (in the dashboard header, next to "Your scholarship dashboard"): confirm the tour restarts from step 1 even though the flag is already set.
8. Mid-tour, press Escape: confirm it closes immediately.
9. Mid-tour, click the X button: confirm it closes immediately.
10. Mid-tour, resize the browser window (or rotate a mobile device/emulator): confirm the spotlight and tooltip both reposition correctly rather than staying stuck at the old coordinates.
11. Keyboard-only pass: Tab to "Show me around" and activate it with Enter; confirm Tab/Shift+Tab can reach Back, Next, and the X close button while the tour is open.
12. Enable "reduce motion" in your OS accessibility settings, reload with the flag cleared, and confirm the tour still works but without the smooth-scroll animation or the spotlight's animated resize between steps (it should snap instantly).
13. Confirm the rest of the page (scrolling, clicking another card) is **not** interactive while the tour is open — the click-blocking layer should prevent it.
14. Desktop and mobile viewport width — confirm the tooltip card never runs off either edge of the screen at common widths (particularly test a narrow ~360px-wide viewport, where the tooltip's CSS `min()` width shrinks below its normal 320px).

- [ ] **Step 6: Commit**

```bash
git add app/components/CardNav.tsx app/components/ChatAssistant.tsx app/page.tsx
git commit -m "Wire the guided product tour into the home dashboard"
```
