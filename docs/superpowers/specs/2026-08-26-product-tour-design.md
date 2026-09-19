# Home dashboard guided product tour

## Problem

The home dashboard (`app/page.tsx`, signed-in view) is currently static — a greeting, a scholarship profile summary card, and a fixed 6-item requirements checklist, with no explanation of what the page's own controls do or where the rest of the product lives. New students land here with no orientation.

## Scope

**In scope:** a spotlight-style guided tour of the home dashboard's own elements only — nav, the profile card, the "View my scholarships" action, the requirements checklist, and the chat launcher. Auto-starts once for a student who just finished onboarding; replayable anytime after via a small trigger in the dashboard header.

**Out of scope:**
- Any page other than `/` — no cross-page tour steps, no tour state that has to survive navigation.
- A tour library (`driver.js` or similar) — hand-rolled, no new dependency, matching how this codebase has consistently built similar UI itself (e.g. the chat assistant's hand-rolled focus trap).
- Automated test coverage — this is pure DOM-measurement/interaction behavior with no data-shape or matching logic to assert, the same reasoning already applied to this repo's other interaction-only features (no `scripts/check-*.mts` exists for the chat assistant's focus trap either). See Testing below for what manual verification covers instead.

## Design

### Steps

Five steps, each pointing at one real element already on the page:

| # | Target | Title | Body |
|---|--------|-------|------|
| 1 | Nav bar | Get around QScout | This is your navigation — jump to any part of QScout from here. |
| 2 | Scholarship profile card | Your scholarship profile | Your saved program, year, and funding preferences live here. |
| 3 | "View my scholarships" button | See your matches | This takes you to your personalized matches, ranked and filterable. |
| 4 | Requirements checklist | Prep checklist | A quick-reference checklist of what most Queen's awards ask for. |
| 5 | Chat launcher | Ask a question | Have a question? Ask the QScout assistant anytime. |

### Targeting

Each target element gets a `data-tour-step="<id>"` attribute — a purpose-built, stable contract rather than relying on CSS class names that could change for styling reasons:

- `data-tour-step="nav"` on `CardNav.tsx`'s `.container` div.
- `data-tour-step="profile-card"` on the `.scholarship-matcher` div in `app/page.tsx`.
- `data-tour-step="view-scholarships"` on the "View my scholarships" button in `app/page.tsx`.
- `data-tour-step="checklist"` on the `.scholarship-grid` div in `app/page.tsx`.
- `data-tour-step="chat-launcher"` on `ChatAssistant.tsx`'s launcher `<button>`.

### Component

New file `app/components/ProductTour.tsx` (client component), mounted once inside `app/page.tsx`'s signed-in dashboard render (after the `!profile` onboarding check, so it only exists once onboarding is complete — matching the home-page-only, post-onboarding scope). Renders via `createPortal(..., document.body)` so its fixed-position overlay is never affected by an ancestor's stacking context, regardless of where the trigger link lives in the page tree.

State: `active: boolean`, `stepIndex: number`, `rect: DOMRect | null` (the current target's measured position).

**Auto-start:** on mount, if `localStorage.getItem("qscout-tour-seen")` is not set, `active` starts `true`. Wrapped in try/catch — if `localStorage` is unavailable, the tour simply doesn't auto-start (fails closed, no crash).

**Replay trigger:** a small text button ("Show me around") rendered in `app/page.tsx`'s `feed-title` row, next to the "Your scholarship dashboard" heading. Calls `restart()` (`stepIndex = 0; active = true`) regardless of the stored flag.

**Per-step positioning** (effect keyed on `[active, stepIndex]`):
1. Resolve `document.querySelector('[data-tour-step="<target>"]')`. If not found (timing race — e.g. `ChatAssistant` hasn't finished its own auth check yet), skip to the next step, or end the tour if this was the last step. Never throw.
2. `target.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" })`.
3. Measure `target.getBoundingClientRect()` immediately, then again after a short delay (400ms, 0 under reduced motion) to catch the position after the scroll settles. Store in `rect`.
4. Add `resize` and `scroll` (capture: true, so scrolling inside any nested container also re-triggers) listeners that re-measure; clean up on step change/unmount.

**Keyboard/focus** (effect keyed on `[active, stepIndex]`): focus the tooltip's Next button on every step change. `Escape` calls `finish()`. Matches the rigor already applied to the chat assistant's dialog.

**Finish/dismiss:** `finish()` sets `active = false`, `stepIndex = 0`, and writes `localStorage.setItem("qscout-tour-seen", "true")` (try/catch, best-effort). Triggered by: clicking X, pressing Escape, or clicking Next on the last step.

### Visual mechanics

Two `position: fixed` elements, both `z-index: 200` (clears every existing z-index in the app — the chat launcher's 40 is the current highest), rendered only while `active && rect`:

1. **Full-viewport click-blocker**: `inset: 0`, transparent background, `pointer-events: auto`. Blocks interaction with the rest of the page while the tour is active — box-shadow (used for the visual dimming, see below) does not participate in hit-testing on its own, so this separate layer is what actually prevents clicks elsewhere on the page.
2. **Spotlight**: sized and positioned exactly to `rect` plus 6px padding on each side, `border-radius: 12px` (rounded to match the app's card language), transparent background, `outline: 2px solid var(--qc-72)` (the same interactive-blue token already used for focus rings and primary buttons throughout the app, e.g. `AuthScreen.module.css`'s `.input:focus-within`), and `box-shadow: 0 0 0 9999px rgba(11, 12, 16, 0.75)` — the standard technique for painting a dimmed scrim everywhere *except* this element's own box. `pointer-events: auto` here too, so the highlighted element itself is also non-interactive during the tour (consistent with the reference screenshots, where the spotlighted controls are visually greyed and inert).

Under `prefers-reduced-motion: reduce`: skip the smooth `scrollIntoView` (use `"auto"`) and skip any CSS transition on the spotlight repositioning between steps (snap instantly, no animated resize/move).

### Tooltip

A card (new `ProductTour.module.css`, matching the dark-surface/rounded-card language already used by `ChatAssistant.module.css`/`Onboarding.module.css`) with fixed width `min(320px, calc(100vw - 32px))`, containing:
- Step counter ("Step 2 of 5")
- Short bold title, then body text
- Back (hidden on step 1) / Next (reads "Done" on the last step) / X close

Positioned via the known fixed width and the target's `rect`:
- **Vertical:** below the target by default (`top: rect.bottom + 12`). If `window.innerHeight - rect.bottom` is less than the tooltip's estimated height (~180px) and there's more room above, flip to above (`bottom: window.innerHeight - rect.top + 12`).
- **Horizontal:** centered on the target's horizontal midpoint, clamped so it never sits closer than 16px to either viewport edge.

### Copy & branding

Title in the existing serif display font (matching card headings elsewhere), body in the standard sans body copy, Next button in the brand blue used by every other primary action button in the app. No generic tour-library look — this is styled as a QScout card, full stop.

## Edge cases

- **Target missing when a step tries to position** (timing race, e.g. `ChatAssistant`'s own async auth check hasn't resolved yet): skip that step automatically, don't crash, don't get stuck.
- **`localStorage` unavailable** (private browsing, blocked storage): auto-start silently doesn't happen; the manual "Show me around" trigger still works every time, since it doesn't depend on reading the flag.
- **Window resized or scrolled mid-step**: spotlight and tooltip both re-measure and reposition live.
- **Student dismisses mid-tour, then returns to the dashboard later**: tour does not auto-start again (flag is already set); "Show me around" still available.

## Testing

No new `scripts/check-*.mts` — this is pure DOM-measurement and interaction behavior with no matching/parsing/data-shape logic to assert, the same reasoning already applied to this repo's other interaction-only features. `npm run build` / `npm run lint` / `git diff --check` confirm it compiles and lints cleanly; manual verification (documented in the plan) covers: the auto-start behavior on a fresh account immediately after onboarding, that it does not auto-start again on a second visit, that "Show me around" replays it, that Escape and X both dismiss and mark it seen, that each of the 5 steps correctly scrolls to and spotlights its real target (including the chat launcher, which is mounted globally in `layout.tsx` rather than inside `app/page.tsx` itself), keyboard-only navigation through all 5 steps, and that resizing the window mid-tour keeps the spotlight and tooltip correctly positioned.
