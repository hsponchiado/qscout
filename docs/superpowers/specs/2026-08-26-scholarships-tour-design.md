# Scholarships page guided tour

## Problem

`app/components/ProductTour.tsx` (already built for the home dashboard, currently on branch `product-tour`, PR #4) has its 5 steps and its `localStorage` key hardcoded inside the component. `/scholarships` — the busiest page in the app, and the one with the least self-explanatory UI (five filter tabs, a stat row, search, and a dense card layout) — has no orientation at all.

## Scope

**In scope:** make `ProductTour` reusable (steps + storage key become props), and use it a second time on `/scholarships` with 4 new steps: the tabs row, the summary stat row, the search bar, and the first rendered scholarship card. Continues on the existing `product-tour` branch/PR — `ProductTour.tsx` doesn't exist on `main` yet, so a fresh branch would have nothing to extend.

**Out of scope:**
- Any change to the tour's visual mechanics, positioning math, accessibility treatment (focus trap, `aria-labelledby`/`aria-describedby`, reduced-motion handling), or retry-on-missing-target logic — all of that is already built, reviewed, and fixed on `product-tour`. This spec only parameterizes it and adds a second set of content.
- Tour steps for `/eligibility` or `/settings` — not requested, no design work done for them here.
- Automated test coverage — same reasoning as the original spec: this repo has no DOM/interaction test framework, and this is pure DOM-measurement/interaction behavior with nothing to assert offline.

## Design

### `ProductTour` becomes reusable

New props:

```ts
type TourStep = { target: string; title: string; body: string };
type ProductTourProps = { steps: TourStep[]; storageKey: string };
```

Every internal reference to the current hardcoded `TOUR_STEPS` becomes `steps` (the prop); every reference to the current hardcoded `STORAGE_KEY` constant becomes the `storageKey` prop. No other internal logic changes — the retry/positioning/focus-trap/reduced-motion/scroll-lock code is untouched, just reads from props instead of module-level constants.

The two constants currently exported implicitly by living inside `ProductTour.tsx` move to where they're used:

- `app/page.tsx` defines `HOME_TOUR_STEPS` (the same 5 steps, copied as-is) and mounts `<ProductTour steps={HOME_TOUR_STEPS} storageKey="qscout-tour-seen-home" />` in place of the current bare `<ProductTour />`.
- `app/scholarships/page.tsx` defines `SCHOLARSHIPS_TOUR_STEPS` (below) and mounts `<ProductTour steps={SCHOLARSHIPS_TOUR_STEPS} storageKey="qscout-tour-seen-scholarships" />`.

The storage key changes from `qscout-tour-seen` to `qscout-tour-seen-home` for the existing tour — safe to rename now since PR #4 hasn't merged/shipped yet, and it keeps the two tours' "seen" state independent (without this, finishing one tour would silently mark the other as seen too).

### New steps (`/scholarships`)

```ts
const SCHOLARSHIPS_TOUR_STEPS: TourStep[] = [
  { target: "tabs", title: "Filter your matches", body: "Recommended for you shows awards that fit your profile. Switch to All routes, Strong matches, Needs review, or Saved to narrow further." },
  { target: "summary", title: "Your numbers at a glance", body: "See how many strong matches you have, how many still need review, and how many funding routes exist in total." },
  { target: "search", title: "Search by name", body: "Looking for a specific scholarship? Search across every award in the catalogue." },
  { target: "card", title: "Reading a result", body: "Save an award with the bookmark icon, check its match status, and open the eligibility check to confirm you qualify." },
];
```

### Targeting

- `data-tour-step="tabs"` on the `.scholarship-tabs` div (`app/scholarships/page.tsx`, the row with the 5 filter buttons).
- `data-tour-step="summary"` on the `.scholarship-summary` div (the strong-matches/to-review/funding-routes stat row).
- `data-tour-step="search"` on the search `<input aria-label="Search scholarships" .../>`.
- `data-tour-step="card"` on the first rendered scholarship card's root `<article className="scholarship-match-card ...">` — both `ScholarshipCard` and `CatalogueCard` gain a new optional prop `isFirstCard?: boolean`, and the `.map((item) => ...)` call site that renders them becomes `.map((item, index) => ...)`, passing `isFirstCard={index === 0}` to whichever component it renders. Inside each component, the attribute is conditional: `data-tour-step={isFirstCard ? "card" : undefined}`.

No special-casing needed for an empty result set (a filtered view with zero cards): `ProductTour`'s existing retry-then-skip-or-finish logic (already built and reviewed) already handles a step whose target never appears in the DOM — it retries a few times, then advances past it (or finishes, if it's the last step). The "card" step being step 4 of 4 means an empty view just ends the tour slightly early rather than getting stuck.

### Trigger placement

A second "Show me around" link, mounted next to the "Your scholarship workspace" `<h2>` (`app/scholarships/page.tsx`'s `.scholarship-page-card-heading` block) — mirroring where it lives next to "Your scholarship dashboard" on the home page.

### Copy & branding

Same as the original spec: styled as a QScout card using the existing `--qc-*` tokens, no new colors, no new visual language. This spec adds no new CSS — `ProductTour.module.css` is untouched.

## Edge cases

- **Empty filtered view on step 4** ("card" target doesn't exist, e.g. a `Needs review` filter with zero results at the exact moment the tour reaches that step): handled generically by the already-built retry/skip logic — no new code needed.
- **Home tour's in-flight "seen" state**: nobody has shipped/seen the home tour in production yet (PR #4 unmerged), so renaming its storage key has no real migration concern.
- **Both tours never run simultaneously**: each page only ever mounts its own `<ProductTour>` instance; there's no scenario where both are `active` at once.

## Testing

No new `scripts/check-*.mts` — same reasoning as the original spec. `npm run build` / `npm run lint` / `git diff --check` confirm it compiles and lints; manual verification (documented in the plan) covers: the home tour still works correctly with its renamed storage key, the new `/scholarships` tour auto-starts once and covers all 4 real elements (including a real check with a filtered/empty view to confirm step 4 degrades gracefully), and the "Show me around" trigger works independently on both pages without one page's tour affecting the other's seen-state.
