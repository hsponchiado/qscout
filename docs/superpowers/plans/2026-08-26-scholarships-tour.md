# Scholarships Page Guided Tour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `ProductTour` reusable (steps + storage key as props) and add a second tour instance to `/scholarships` covering the tabs row, summary stats, search bar, and a scholarship card.

**Architecture:** Task 1 refactors `ProductTour.tsx` to accept `steps`/`storageKey` props instead of hardcoded constants and updates the home page's existing usage to match (behavior-preserving). Task 2 adds the new step content, four `data-tour-step` targets, and a second `<ProductTour>` mount on `/scholarships`.

**Tech Stack:** Same as the original product-tour feature — React 19 client component, no new dependency.

## Global Constraints

- Continue on the existing `product-tour` branch (already checked out) — `ProductTour.tsx` doesn't exist on `main` yet.
- No new dependency.
- No change to the tour's visual mechanics, positioning math, accessibility treatment, or retry logic — only parameterize what already works.
- No new `scripts/check-*.mts` — same reasoning as the original plan (no DOM/interaction test framework in this repo; verification is manual).
- Storage key for the home tour changes from `qscout-tour-seen` to `qscout-tour-seen-home` (safe now, unshipped); the new scholarships tour uses `qscout-tour-seen-scholarships`.

---

### Task 1: Make `ProductTour` reusable, update the home page's usage

**Files:**
- Modify: `app/components/ProductTour.tsx` (full-file replacement — see below)
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: nothing new.
- Produces: `export type TourStep = { target: string; title: string; body: string }` (now exported, so page files can type their own step arrays) and `export function ProductTour({ steps, storageKey }: { steps: TourStep[]; storageKey: string }): JSX.Element`. Task 2 imports both.

- [ ] **Step 1: Replace the full contents of `app/components/ProductTour.tsx`**

```tsx
"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import styles from "./ProductTour.module.css";

export type TourStep = { target: string; title: string; body: string };
type ProductTourProps = { steps: TourStep[]; storageKey: string };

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

export function ProductTour({ steps, storageKey }: ProductTourProps) {
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [tooltipSize, setTooltipSize] = useState(TOOLTIP_INITIAL_SIZE);
  const nextButtonRef = useRef<HTMLButtonElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      if (!localStorage.getItem(storageKey)) setActive(true);
    } catch {
      // localStorage unavailable (e.g. private browsing) -- skip auto-start, "Show me around" still works
    }
  }, [storageKey]);

  const finish = () => {
    setActive(false);
    setStepIndex(0);
    setRect(null);
    try { localStorage.setItem(storageKey, "true"); } catch { /* best-effort */ }
    triggerButtonRef.current?.focus();
  };

  const restart = () => {
    setStepIndex(0);
    setActive(true);
  };

  useEffect(() => {
    if (!active) return;
    const step = steps[stepIndex];
    let retryTimeout: ReturnType<typeof setTimeout> | undefined;
    let settleTimeout: ReturnType<typeof setTimeout> | undefined;
    let updateRect: (() => void) | undefined;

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
        } else finish();
        return;
      }

      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" });

      updateRect = () => setRect(target.getBoundingClientRect());
      updateRect();
      settleTimeout = setTimeout(updateRect, prefersReducedMotion ? 0 : 400);

      window.addEventListener("resize", updateRect);
      window.addEventListener("scroll", updateRect, true);
    };
    attempt(TARGET_RETRIES);

    return () => {
      clearTimeout(retryTimeout);
      clearTimeout(settleTimeout);
      if (!updateRect) return;
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [active, stepIndex, steps]);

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

  return <>
    <button type="button" className={styles.trigger} ref={triggerButtonRef} onClick={restart}>Show me around</button>
    {active && rect && createPortal(
      <div className={styles.overlay} role="dialog" aria-labelledby={`${STEP_COUNT_ID} ${TITLE_ID}`} aria-describedby={BODY_ID}>
        <div className={styles.spotlight} style={{ top: rect.top - SPOTLIGHT_PADDING, left: rect.left - SPOTLIGHT_PADDING, width: rect.width + SPOTLIGHT_PADDING * 2, height: rect.height + SPOTLIGHT_PADDING * 2 }} />
        <div className={styles.tooltip} ref={tooltipRef} style={tooltipStyle}>
          <div className={styles.tooltipHeader}>
            <span className={styles.stepCount} id={STEP_COUNT_ID}>Step {stepIndex + 1} of {steps.length}</span>
            <button type="button" className={styles.close} onClick={finish} aria-label="Close tour"><X size={16} /></button>
          </div>
          <p className={styles.tooltipTitle} id={TITLE_ID}>{step.title}</p>
          <p className={styles.tooltipBody} id={BODY_ID}>{step.body}</p>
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

`ProductTour.module.css` is untouched — no styling changed, only the TSX's data source.

- [ ] **Step 2: Update the import in `app/page.tsx`**

Find:

```tsx
import { ProductTour } from "./components/ProductTour";
```

Replace with:

```tsx
import { ProductTour, type TourStep } from "./components/ProductTour";
```

- [ ] **Step 3: Add `HOME_TOUR_STEPS` to `app/page.tsx`**

Find:

```tsx
] as const;

function getKingstonGreeting() {
```

Replace with:

```tsx
] as const;

const HOME_TOUR_STEPS: TourStep[] = [
  { target: "nav", title: "Get around QScout", body: "This is your navigation — jump to any part of QScout from here." },
  { target: "profile-card", title: "Your scholarship profile", body: "Your saved program, year, and funding preferences live here." },
  { target: "view-scholarships", title: "See your matches", body: "This takes you to your personalized matches, ranked and filterable." },
  { target: "checklist", title: "Prep checklist", body: "A quick-reference checklist of what most Queen's awards ask for." },
  { target: "chat-launcher", title: "Ask a question", body: "Have a question? Ask the QScout assistant anytime." },
];

function getKingstonGreeting() {
```

- [ ] **Step 4: Update the `<ProductTour>` mount site in `app/page.tsx`**

Find:

```tsx
        <div className="feed-title"><div><h2>Your scholarship dashboard</h2></div><ProductTour /></div>
```

Replace with:

```tsx
        <div className="feed-title"><div><h2>Your scholarship dashboard</h2></div><ProductTour steps={HOME_TOUR_STEPS} storageKey="qscout-tour-seen-home" /></div>
```

- [ ] **Step 5: Verify it builds and lints**

Run:
```bash
npm run build
npm run lint
git diff --check
```
Expected: clean build, no new errors or warnings, no whitespace errors.

- [ ] **Step 6: Commit**

```bash
git add app/components/ProductTour.tsx app/page.tsx
git commit -m "Make ProductTour reusable (steps/storageKey as props)"
```

---

### Task 2: Add the `/scholarships` tour

**Files:**
- Modify: `app/scholarships/page.tsx`

**Interfaces:**
- Consumes: `ProductTour` and `TourStep` from Task 1 (`import { ProductTour, type TourStep } from "../components/ProductTour";` — note the relative path is `../components/` from `app/scholarships/page.tsx`, not `./components/` as in `app/page.tsx`). Consumes the four `data-tour-step` id strings this task itself defines: `"tabs"`, `"summary"`, `"search"`, `"card"`.
- Produces: nothing consumed by later tasks — this is the last task in the plan.

- [ ] **Step 1: Add the import**

Find:

```tsx
import Logo from "../components/Logo";
```

Replace with:

```tsx
import Logo from "../components/Logo";
import { ProductTour, type TourStep } from "../components/ProductTour";
```

- [ ] **Step 2: Add `SCHOLARSHIPS_TOUR_STEPS`**

Find:

```tsx
const defaultAnswers = Object.fromEntries(scholarships.map((scholarship) => [scholarship.id, {}])) as Record<string, Record<string, AnswerValue>>;

function savedKey(kind: "static" | "catalogue", id: string) {
```

Replace with:

```tsx
const defaultAnswers = Object.fromEntries(scholarships.map((scholarship) => [scholarship.id, {}])) as Record<string, Record<string, AnswerValue>>;

const SCHOLARSHIPS_TOUR_STEPS: TourStep[] = [
  { target: "tabs", title: "Filter your matches", body: "Recommended for you shows awards that fit your profile. Switch to All routes, Strong matches, Needs review, or Saved to narrow further." },
  { target: "summary", title: "Your numbers at a glance", body: "See how many strong matches you have, how many still need review, and how many funding routes exist in total." },
  { target: "search", title: "Search by name", body: "Looking for a specific scholarship? Search across every award in the catalogue." },
  { target: "card", title: "Reading a result", body: "Save an award with the bookmark icon, check its match status, and open the eligibility check to confirm you qualify." },
];

function savedKey(kind: "static" | "catalogue", id: string) {
```

- [ ] **Step 3: Thread `isFirstCard` through `ScholarshipCard`**

Find:

```tsx
function ScholarshipCard({ scholarship, answers, saved, onToggleSave, deadlineText, actionHint, isGlowing, applicationStatus, onStatusChange }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean; applicationStatus?: ApplicationStatus; onStatusChange?: (status: ApplicationStatus) => void }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];

  return <article id={`card-static-${scholarship.id}`} tabIndex={-1} className={`scholarship-match-card ${evaluation.status}${isGlowing ? " highlight-glow" : ""}`}>
```

Replace with:

```tsx
function ScholarshipCard({ scholarship, answers, saved, onToggleSave, deadlineText, actionHint, isGlowing, isFirstCard, applicationStatus, onStatusChange }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean; isFirstCard?: boolean; applicationStatus?: ApplicationStatus; onStatusChange?: (status: ApplicationStatus) => void }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];

  return <article id={`card-static-${scholarship.id}`} tabIndex={-1} data-tour-step={isFirstCard ? "card" : undefined} className={`scholarship-match-card ${evaluation.status}${isGlowing ? " highlight-glow" : ""}`}>
```

- [ ] **Step 4: Thread `isFirstCard` through `CatalogueCard`**

Find:

```tsx
function CatalogueCard({ award, context, answers, saved, onToggleSave, deadlineText, actionHint, isGlowing, applicationStatus, onStatusChange }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean; applicationStatus?: ApplicationStatus; onStatusChange?: (status: ApplicationStatus) => void }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const requirementSentences = catalogueRequirementSentences(award);
  const checklist: ChecklistItem[] = evaluation.status === "not-eligible" ? [] : catalogueChecklist(award, context, answers);
  const matchScore = catalogueMatchScore(checklist);
  const confidence = catalogueConfidence(checklist);

  return <article id={`card-catalogue-${award.id}`} tabIndex={-1} className={`scholarship-match-card catalogue-award ${evaluation.status}${isGlowing ? " highlight-glow" : ""}`}>
```

Replace with:

```tsx
function CatalogueCard({ award, context, answers, saved, onToggleSave, deadlineText, actionHint, isGlowing, isFirstCard, applicationStatus, onStatusChange }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean; isFirstCard?: boolean; applicationStatus?: ApplicationStatus; onStatusChange?: (status: ApplicationStatus) => void }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const requirementSentences = catalogueRequirementSentences(award);
  const checklist: ChecklistItem[] = evaluation.status === "not-eligible" ? [] : catalogueChecklist(award, context, answers);
  const matchScore = catalogueMatchScore(checklist);
  const confidence = catalogueConfidence(checklist);

  return <article id={`card-catalogue-${award.id}`} tabIndex={-1} data-tour-step={isFirstCard ? "card" : undefined} className={`scholarship-match-card catalogue-award ${evaluation.status}${isGlowing ? " highlight-glow" : ""}`}>
```

- [ ] **Step 5: Pass `isFirstCard` from the render loop**

Find:

```tsx
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item) => {
        const deadlineText = view === "saved" ? itemDeadlineText(item) : undefined;
        return item.kind === "static"
          ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-static-${item.scholarship.id}`} applicationStatus={view === "saved" ? applicationStatuses.get(savedKey("static", item.scholarship.id)) ?? "not-started" : undefined} onStatusChange={view === "saved" ? (status) => changeApplicationStatus("static", item.scholarship.id, status) : undefined} />
          : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-catalogue-${item.award.id}`} applicationStatus={view === "saved" ? applicationStatuses.get(savedKey("catalogue", item.award.id)) ?? "not-started" : undefined} onStatusChange={view === "saved" ? (status) => changeApplicationStatus("catalogue", item.award.id, status) : undefined} />;
```

Replace with:

```tsx
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item, index) => {
        const deadlineText = view === "saved" ? itemDeadlineText(item) : undefined;
        return item.kind === "static"
          ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-static-${item.scholarship.id}`} isFirstCard={index === 0} applicationStatus={view === "saved" ? applicationStatuses.get(savedKey("static", item.scholarship.id)) ?? "not-started" : undefined} onStatusChange={view === "saved" ? (status) => changeApplicationStatus("static", item.scholarship.id, status) : undefined} />
          : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-catalogue-${item.award.id}`} isFirstCard={index === 0} applicationStatus={view === "saved" ? applicationStatuses.get(savedKey("catalogue", item.award.id)) ?? "not-started" : undefined} onStatusChange={view === "saved" ? (status) => changeApplicationStatus("catalogue", item.award.id, status) : undefined} />;
```

- [ ] **Step 6: Tag the tabs row, summary row, and search input; mount `<ProductTour>`**

Find:

```tsx
      <div className="scholarship-page-card-heading"><div><p className="type">PERSONALIZED ELIGIBILITY CHECK</p><h2 id="matches-title">Your scholarship workspace</h2><p className="scholarship-workspace-intro">{totalMatches} strong {totalMatches === 1 ? "match" : "matches"} so far. Complete each card’s questions to make the result more precise.</p></div><div className="scholarship-page-badge"><Sparkles size={16} />Requirements on QScout</div></div>
```

Replace with:

```tsx
      <div className="scholarship-page-card-heading"><div><p className="type">PERSONALIZED ELIGIBILITY CHECK</p><h2 id="matches-title">Your scholarship workspace</h2><p className="scholarship-workspace-intro">{totalMatches} strong {totalMatches === 1 ? "match" : "matches"} so far. Complete each card’s questions to make the result more precise.</p></div><ProductTour steps={SCHOLARSHIPS_TOUR_STEPS} storageKey="qscout-tour-seen-scholarships" /><div className="scholarship-page-badge"><Sparkles size={16} />Requirements on QScout</div></div>
```

Find:

```tsx
      <div className="scholarship-summary"><div><strong>{totalMatches}</strong><span>strong matches</span></div><div><strong>{totalReviews}</strong><span>to review</span></div><div><strong>{totalRoutes}</strong><span>funding routes</span></div></div>
      <div className="scholarship-tabs"><button className={view === "recommended" ? "active" : ""} type="button" onClick={() => setView("recommended")}>Recommended for you <span>{recommendedCount}</span></button><button className={view === "all" ? "active" : ""} type="button" onClick={() => setView("all")}>All routes <span>{totalRoutes}</span></button><button className={view === "matches" ? "active" : ""} type="button" onClick={() => setView("matches")}>Strong matches <span>{totalMatches}</span></button><button className={view === "review" ? "active" : ""} type="button" onClick={() => setView("review")}>Needs review <span>{totalReviews}</span></button><button className={view === "saved" ? "active" : ""} type="button" onClick={() => setView("saved")}>Saved <span>{savedKeys.size}</span></button></div>
      <div className="scholarship-catalogue-toolbar"><div><b>Queen’s scholarship catalogue</b><small>{catalogueStatus === "loading" ? "Loading every listed award…" : catalogueStatus === "ready" ? `${catalogue.length} awards loaded from the published catalogue${catalogueFetchedAt ? ` · updated ${new Date(catalogueFetchedAt).toLocaleDateString()}` : ""}` : "The live catalogue is unavailable; showing the core routes."}</small></div><input aria-label="Search scholarships" placeholder="Search awards" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
```

Replace with:

```tsx
      <div className="scholarship-summary" data-tour-step="summary"><div><strong>{totalMatches}</strong><span>strong matches</span></div><div><strong>{totalReviews}</strong><span>to review</span></div><div><strong>{totalRoutes}</strong><span>funding routes</span></div></div>
      <div className="scholarship-tabs" data-tour-step="tabs"><button className={view === "recommended" ? "active" : ""} type="button" onClick={() => setView("recommended")}>Recommended for you <span>{recommendedCount}</span></button><button className={view === "all" ? "active" : ""} type="button" onClick={() => setView("all")}>All routes <span>{totalRoutes}</span></button><button className={view === "matches" ? "active" : ""} type="button" onClick={() => setView("matches")}>Strong matches <span>{totalMatches}</span></button><button className={view === "review" ? "active" : ""} type="button" onClick={() => setView("review")}>Needs review <span>{totalReviews}</span></button><button className={view === "saved" ? "active" : ""} type="button" onClick={() => setView("saved")}>Saved <span>{savedKeys.size}</span></button></div>
      <div className="scholarship-catalogue-toolbar"><div><b>Queen’s scholarship catalogue</b><small>{catalogueStatus === "loading" ? "Loading every listed award…" : catalogueStatus === "ready" ? `${catalogue.length} awards loaded from the published catalogue${catalogueFetchedAt ? ` · updated ${new Date(catalogueFetchedAt).toLocaleDateString()}` : ""}` : "The live catalogue is unavailable; showing the core routes."}</small></div><input aria-label="Search scholarships" placeholder="Search awards" data-tour-step="search" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
```

- [ ] **Step 7: Verify it builds and lints**

Run:
```bash
npm run build
npm run lint
git diff --check
```
Expected: clean build, no new errors or warnings, no whitespace errors.

- [ ] **Step 8: Manual verification**

Sign in with a real account. Then:

1. In devtools, run `localStorage.removeItem("qscout-tour-seen-scholarships")`, navigate to `/scholarships`, hard-reload.
2. Confirm the tour auto-starts on "Step 1 of 4", spotlighting the tabs row.
3. Step through all 4: tabs → summary stats → search bar → first scholarship card. Confirm each spotlights the right real element.
4. Confirm the home page's tour (`localStorage.removeItem("qscout-tour-seen-home")`, reload `/`) still works exactly as before, independently of the scholarships tour's seen-state — completing one should not mark the other as seen.
5. Switch to a filter with zero results (e.g. search for something that matches nothing, or use "Needs review" if it happens to be empty for this account) while re-running the tour, and confirm step 4 (the card step) degrades gracefully — either skips forward or ends the tour, rather than hanging.
6. Click "Show me around" next to "Your scholarship workspace" — confirm it replays from step 1.
7. Repeat the Escape/X/keyboard-only/reduced-motion checks from the original plan's Task 2 verification list, scoped to this page.

- [ ] **Step 9: Commit**

```bash
git add app/scholarships/page.tsx
git commit -m "Add guided tour to the scholarships page"
```
