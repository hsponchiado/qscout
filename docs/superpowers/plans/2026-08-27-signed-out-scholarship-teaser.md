# Signed-Out Scholarship Teaser Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show every signed-out visitor to `/` a swipeable preview of real, live scholarship listings before the sign-up/sign-in form, ending in a "Create an account to continue" CTA (and an always-visible "Sign in" escape hatch for returning users).

**Architecture:** A new pure data-shaping module (`app/lib/teaser-cards.ts`) normalizes and randomly samples from the existing static scholarship list and the existing live `/api/scholarships` catalogue into a small, presentation-only card shape. A new client component (`ScholarshipTeaser.tsx`) renders those cards in a hand-rolled single-card carousel (drag, arrows, dots, keyboard) with no new dependency. `app/page.tsx` renders this teaser instead of `AuthScreen` for signed-out visitors, with a small local state machine to hand off to `AuthScreen` (extended with an `initialMode` prop) once the visitor clicks through.

**Tech Stack:** Next.js App Router, React 19, TypeScript, existing `/api/scholarships` route, existing `app/lib/scholarships-data.ts` and `app/lib/catalogue-matching.ts` helpers. No new dependencies.

## Global Constraints

- Never invent a dollar value — a live catalogue award only gets a `value` field on its teaser card if the source has already provided one; otherwise the field is omitted entirely (spec: Data).
- No personalization, no eligibility claims, no "this fits you" language on any card — this is a public browse, not a preview of matching (spec: Honesty guardrails).
- No outbound links to Queen's from this screen (spec: Scope / Honesty guardrails).
- No new dependency — carousel is built with plain pointer events and CSS, matching how `ProductTour.tsx` and the chat assistant's focus trap are already hand-rolled in this codebase (spec: Scope).
- No `localStorage` "seen once" flag — every signed-out visit shows the teaser; the always-visible "Sign in" link is what keeps this from adding friction for returning users (spec: Scope, CTA & returning visitors).
- Keyboard-accessible controls (spec: Interaction; also a standing CLAUDE.md coding convention).
- `prefers-reduced-motion: reduce` disables drag/commit animation — arrow and dot clicks swap the card instantly instead (spec: Interaction).

---

## Task 1: Teaser card data helper

**Files:**
- Create: `app/lib/teaser-cards.ts`
- Create: `scripts/check-teaser-cards.mts`

**Interfaces:**
- Produces: `type TeaserCard = { title: string; blurb: string; value?: string }`, `buildTeaserCards(staticAwards: ScholarshipDefinition[], liveAwards: CatalogueAward[]): TeaserCard[]`, `pickRandomTeaserCards(cards: TeaserCard[], count: number): TeaserCard[]` — all exported from `app/lib/teaser-cards.ts`. Task 2 imports and calls these directly.

- [ ] **Step 1: Write the failing self-check script**

Create `scripts/check-teaser-cards.mts`:

```ts
import { buildTeaserCards, pickRandomTeaserCards } from "../app/lib/teaser-cards.ts";
import type { ScholarshipDefinition } from "../app/lib/scholarships-data.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

function staticAward(overrides: Partial<ScholarshipDefinition> = {}): ScholarshipDefinition {
  return {
    id: "test-static",
    title: "Test Static Award",
    label: "Test",
    summary: "A test summary.",
    value: "$1,000",
    application: "Automatic",
    requirements: [],
    questions: [],
    evaluate: () => ({ status: "match", reason: "test" }),
    ...overrides,
  };
}

function liveAward(overrides: Partial<CatalogueAward> = {}): CatalogueAward {
  return {
    id: "test-live",
    section: "Test Section",
    title: "Test Live Award",
    details: "This award requires a minimum GPA. Applications are due in March.",
    sourceUrl: "https://example.com",
    sourceLabel: "Test source",
    applicationRequired: true,
    ...overrides,
  };
}

// buildTeaserCards
const staticCards = buildTeaserCards([staticAward()], []);
check(
  "static award keeps its title, summary, and value",
  staticCards[0].title === "Test Static Award" && staticCards[0].blurb === "A test summary." && staticCards[0].value === "$1,000"
);

const liveCards = buildTeaserCards([], [liveAward()]);
check("live award has no value field", liveCards[0].value === undefined);
check(
  "live award blurb is the first published sentence, not the whole details block",
  liveCards[0].blurb === "This award requires a minimum GPA."
);

const combined = buildTeaserCards([staticAward()], [liveAward()]);
check("combined pool includes both the static and live award", combined.length === 2);

// pickRandomTeaserCards
const pool = [
  buildTeaserCards([staticAward({ id: "a", title: "A" })], [])[0],
  buildTeaserCards([staticAward({ id: "b", title: "B" })], [])[0],
  buildTeaserCards([staticAward({ id: "c", title: "C" })], [])[0],
];

const pickedFewer = pickRandomTeaserCards(pool, 2);
check("picking fewer than the pool size returns exactly that many cards", pickedFewer.length === 2);
check(
  "picked cards are unique (no duplicates)",
  new Set(pickedFewer.map((card) => card.title)).size === pickedFewer.length
);

const pickedMore = pickRandomTeaserCards(pool, 10);
check("picking more than the pool size returns the whole pool, no padding", pickedMore.length === pool.length);

const pickedFromEmpty = pickRandomTeaserCards([], 5);
check("picking from an empty pool returns an empty array", pickedFromEmpty.length === 0);

if (failures > 0) {
  console.error(`${failures} check(s) failed.`);
  process.exit(1);
} else {
  console.log("All checks passed.");
}
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node scripts/check-teaser-cards.mts`
Expected: FAIL — `Cannot find module '../app/lib/teaser-cards.ts'` (the module doesn't exist yet).

- [ ] **Step 3: Write the minimal implementation**

Create `app/lib/teaser-cards.ts`:

```ts
import { catalogueRequirementSentences, type CatalogueAward } from "./catalogue-matching";
import type { ScholarshipDefinition } from "./scholarships-data";

export type TeaserCard = {
  title: string;
  blurb: string;
  value?: string;
};

export function buildTeaserCards(staticAwards: ScholarshipDefinition[], liveAwards: CatalogueAward[]): TeaserCard[] {
  const fromStatic: TeaserCard[] = staticAwards.map((award) => ({
    title: award.title,
    blurb: award.summary,
    value: award.value,
  }));
  const fromLive: TeaserCard[] = liveAwards.map((award) => ({
    title: award.title,
    blurb: catalogueRequirementSentences(award)[0] ?? award.details,
  }));
  return [...fromStatic, ...fromLive];
}

export function pickRandomTeaserCards(cards: TeaserCard[], count: number): TeaserCard[] {
  const shuffled = [...cards];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, Math.min(count, shuffled.length));
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `node scripts/check-teaser-cards.mts`
Expected: every line starts with `PASS:`, final line `All checks passed.`, exit code 0.

- [ ] **Step 5: Commit**

```bash
git add app/lib/teaser-cards.ts scripts/check-teaser-cards.mts
git commit -m "feat: add teaser card data helper for the signed-out scholarship teaser"
```

---

## Task 2: `ScholarshipTeaser` component

**Files:**
- Create: `app/components/ScholarshipTeaser.tsx`
- Create: `app/components/ScholarshipTeaser.module.css`

**Interfaces:**
- Consumes: `TeaserCard`, `buildTeaserCards`, `pickRandomTeaserCards` from `app/lib/teaser-cards.ts` (Task 1); `scholarships` (aliased `staticScholarships`) from `app/lib/scholarships-data.ts`; `type CatalogueAward` from `app/lib/catalogue-matching.ts`; the existing `GET /api/scholarships` route, which responds `{ sourceUrl: string; fetchedAt: string; scholarships: CatalogueAward[] }` on success.
- Produces: `export function ScholarshipTeaser({ onCreateAccount, onSignIn }: { onCreateAccount: () => void; onSignIn: () => void })`, a default-exportable client component. Task 3 renders it and supplies both callbacks.

- [ ] **Step 1: Create the CSS module**

Create `app/components/ScholarshipTeaser.module.css`:

```css
.page{min-height:100vh;display:grid;place-items:center;padding:40px 20px;position:relative}
.card{width:min(560px,100%);background:var(--qc-173);backdrop-filter:blur(20px);border:1px solid var(--qc-158);border-radius:22px;box-shadow:0 24px 70px var(--qc-174);padding:36px;position:relative}
.brand{display:flex;align-items:center;gap:8px;color:var(--qc-72);font-family:Newsreader,serif;font-size:25px;font-weight:600}
.eyebrow{color:var(--qc-175);font-size:10px;font-weight:700;letter-spacing:.12em;margin:36px 0 9px}
.card h1{color:var(--qc-176);font-family:Newsreader,serif;font-size:32px;letter-spacing:-1px;line-height:1.05;margin:0}
.intro{color:var(--qc-177);font-size:14px;line-height:1.5;margin:12px 0 24px}

.carousel{align-items:center;display:flex;gap:12px;outline:none}
.carousel:focus-visible .cardFace{box-shadow:0 0 0 3px var(--qc-182)}
.arrow{align-items:center;background:var(--qc-179);border:1px solid var(--qc-180);border-radius:999px;color:var(--qc-72);cursor:pointer;display:flex;flex:0 0 auto;height:38px;justify-content:center;width:38px}
.arrow:hover:not(:disabled){background:var(--qc-199)}
.arrow:disabled{color:var(--qc-190);cursor:not-allowed;opacity:.5}
.cardFace{background:var(--qc-179);border:1px solid var(--qc-180);border-radius:16px;display:grid;flex:1 1 auto;gap:10px;min-height:180px;padding:22px;touch-action:pan-y}
.cardBadge{align-items:center;color:var(--qc-175);display:inline-flex;font-size:10px;font-weight:700;gap:6px;letter-spacing:.08em;text-transform:uppercase}
.cardFace h2{color:var(--qc-176);font-family:Newsreader,serif;font-size:21px;letter-spacing:-.3px;margin:0}
.cardFace p{color:var(--qc-177);font-size:13px;line-height:1.5;margin:0}
.cardValue{color:var(--qc-72);font-size:13px;font-weight:700}

.dots{display:flex;gap:6px;justify-content:center;margin:16px 0 26px}
.dot,.dotActive{background:var(--qc-180);border:0;border-radius:999px;cursor:pointer;height:6px;padding:0;width:6px}
.dotActive{background:var(--qc-72);width:18px}

.submit{align-items:center;background:var(--qc-72);border:0;border-radius:9px;color:var(--qc-11);cursor:pointer;display:flex;font:600 13px 'DM Sans',sans-serif;gap:7px;height:46px;justify-content:center;width:100%}
.submit:hover{background:var(--qc-184)}
.submit:active{transform:scale(.97)}
.switch{color:var(--qc-196);font-size:12px;margin:14px 0 0;text-align:center}
.switch button{background:transparent;border:0;color:var(--qc-72);cursor:pointer;font:700 12px 'DM Sans',sans-serif;padding:0}

@media(max-width:600px){
  .card{padding:26px 20px}
  .card h1{font-size:27px}
  .cardFace{min-height:220px;padding:18px}
}
```

This reuses the same `--qc-*` theme tokens `AuthScreen.module.css` already uses (`--qc-72` brand blue, `--qc-173`/`--qc-174`/`--qc-158` card surface/shadow/border, etc. — defined in `app/theme.css`), so the teaser and the auth card look like one continuous flow.

- [ ] **Step 2: Create the component**

Create `app/components/ScholarshipTeaser.tsx`:

```tsx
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

  const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
            style={prefersReducedMotion() ? undefined : { transform: `translateX(${dragOffset}px)`, transition: isDragging ? "none" : "transform 0.2s ease" }}
          >
            <span className={styles.cardBadge}><Sparkles size={14} />Published by Queen’s</span>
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
```

- [ ] **Step 3: Verify it compiles and lints**

Run: `npm run build`
Expected: build succeeds, no type errors in `ScholarshipTeaser.tsx` or `teaser-cards.ts`.

Run: `npm run lint`
Expected: no new errors (the repo currently has 7 pre-existing warnings in other files — see none should appear for the two new files).

- [ ] **Step 4: Commit**

```bash
git add app/components/ScholarshipTeaser.tsx app/components/ScholarshipTeaser.module.css
git commit -m "feat: add ScholarshipTeaser carousel component"
```

---

## Task 3: Wire the teaser into the signed-out flow

**Files:**
- Modify: `app/components/AuthScreen.tsx` (around line 20, the `mode` state)
- Modify: `app/page.tsx` (imports, state, and the `!user` branch)

**Interfaces:**
- Consumes: `ScholarshipTeaser` from Task 2.
- Produces: `AuthScreen` now accepts an optional `initialMode?: "sign-up" | "sign-in"` prop (defaults to `"sign-up"`, preserving today's behavior for every other caller — there are none today besides `page.tsx`, so this is a pure addition, not a breaking change).

- [ ] **Step 1: Add `initialMode` to `AuthScreen`**

In `app/components/AuthScreen.tsx`, change:

```ts
export function AuthScreen() {
  const [mode, setMode] = useState<"sign-up" | "sign-in">("sign-up");
```

to:

```ts
type AuthScreenProps = {
  initialMode?: "sign-up" | "sign-in";
};

export function AuthScreen({ initialMode = "sign-up" }: AuthScreenProps = {}) {
  const [mode, setMode] = useState<"sign-up" | "sign-in">(initialMode);
```

- [ ] **Step 2: Render the teaser before `AuthScreen` in `page.tsx`**

In `app/page.tsx`, add the import alongside the existing component imports:

```ts
import { ScholarshipTeaser } from "./components/ScholarshipTeaser";
```

Add a new state hook next to the existing `profile`/`user`/`message`/`greeting` ones:

```ts
const [authMode, setAuthMode] = useState<"teaser" | "sign-up" | "sign-in">("teaser");
```

Replace:

```ts
if (!user) return <AuthScreen />;
```

with:

```ts
if (!user) {
  if (authMode === "teaser") {
    return <ScholarshipTeaser onCreateAccount={() => setAuthMode("sign-up")} onSignIn={() => setAuthMode("sign-in")} />;
  }
  return <AuthScreen initialMode={authMode} />;
}
```

- [ ] **Step 3: Verify it compiles and lints**

Run: `npm run build && npm run lint`
Expected: both succeed, no new errors.

- [ ] **Step 4: Manual verification**

Run: `npm run dev`, then in a browser (or via `claude-in-chrome` if verifying visually is difficult in your environment — note in `docs/superpowers/specs/2026-08-27-signed-out-scholarship-teaser-design.md`'s history that WebGL canvases don't render reliably under browser automation in this repo's sandbox, but this teaser is plain DOM/CSS, not WebGL, so automated screenshots should work fine here):

1. Open `/` signed out. Confirm the teaser (not the sign-up form) appears first.
2. Swipe/drag the card left and right; confirm it advances/retreats and snaps back if the drag doesn't cross the threshold.
3. Click both arrow buttons; confirm they're disabled at the first/last card respectively.
4. Click a few dot indicators; confirm they jump directly to that card.
5. Tab to the carousel and press the arrow keys; confirm keyboard navigation works.
6. Click "Create an account to continue"; confirm `AuthScreen` appears in sign-up mode (heading "Your scholarships, in one place.").
7. Reload, click "Sign in" instead; confirm `AuthScreen` appears in sign-in mode (heading "Welcome back.").
8. Complete an actual sign-up with a fresh account; confirm the flow still ends on Onboarding exactly as it does today (the teaser only affects what's shown before sign-up, not anything after).
9. In devtools, enable "Emulate CSS prefers-reduced-motion: reduce", reload, and confirm dragging no longer animates and dot/arrow clicks swap the card instantly.
10. In devtools, block the `/api/scholarships` request (Network tab → right-click → Block request URL) and reload; confirm the teaser still renders using the 6 static cards instead of failing to load.

- [ ] **Step 5: Commit**

```bash
git add app/components/AuthScreen.tsx app/page.tsx
git commit -m "feat: show the scholarship teaser before sign-up for signed-out visitors"
```

---

## Task 4: Documentation and final verification

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: nothing new — this task only documents what Tasks 1-3 built.

- [ ] **Step 1: Update `CLAUDE.md`'s "Key files" table**

Add two rows near `AuthScreen.tsx`'s existing entry:

```markdown
| `app/components/ScholarshipTeaser.tsx` | Signed-out landing screen shown before `AuthScreen`: a swipeable carousel of real, live/static scholarship samples (no personalization, no eligibility claims) ending in "Create an account to continue" / "Sign in" |
| `app/lib/teaser-cards.ts` | Pure helpers that normalize static + live catalogue awards into the teaser's stripped-down card shape and pick a random subset; self-checked by `scripts/check-teaser-cards.mts` |
```

- [ ] **Step 2: Add a short subsection under "Authentication"**

Append after the existing Authentication section's last paragraph (the one describing sign-in/enumeration-prevention being unchanged):

```markdown
Signed-out visitors to `/` see `ScholarshipTeaser` before `AuthScreen` — a swipeable preview of real scholarship titles/blurbs/values (mixed from the static list and the live `/api/scholarships` catalogue, randomly sampled per page load) with no personalization or eligibility claims. It always shows, even for a returning user who just signed out, but keeps an always-visible "Sign in" link so that never adds real friction. Its two buttons just set which mode `AuthScreen` opens in (`initialMode` prop) — no new route, no `localStorage` "seen" flag.
```

- [ ] **Step 3: Update the known limitations note about `scripts/check-catalogue-*.mts`**

In the existing bullet that lists `scripts/check-catalogue-question-relevance.mts` and `scripts/check-catalogue-checklist.mts`, add a clause mentioning the new script, e.g. append: `; `scripts/check-teaser-cards.mts` self-checks the teaser's data-shaping helpers the same way.`

- [ ] **Step 4: Full verification pass**

Run: `npm run build`
Expected: succeeds.

Run: `npm run lint`
Expected: succeeds, same pre-existing warning count as before this feature (no new warnings).

Run: `node scripts/check-teaser-cards.mts`
Expected: `All checks passed.`

Run: `git diff --check`
Expected: no output (no trailing whitespace/conflict markers).

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: document the signed-out scholarship teaser in CLAUDE.md"
```
