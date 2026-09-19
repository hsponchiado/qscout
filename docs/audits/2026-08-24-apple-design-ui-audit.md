# Apple-design UI audit

Audit only — no code changed. Findings from a full read of `app/globals.css`, `app/theme.css`, `app/palette.css`, every component in `app/components/`, `app/scholarships/page.tsx`, `app/eligibility/page.tsx` → `app/scholarship-check/page.tsx`, `app/settings/page.tsx`, `app/layout.tsx`, and `package.json`, evaluated against the `apple-design` skill's principles (response/latency, interruptibility, spatial consistency, materials, reduced-motion, typography).

**Constraint carried into every recommendation below: preserve QScout's current identity.** Blue `#11335D` / yellow `#EEBD31` / red `#9D1939`, serif `Newsreader` headings over `DM Sans` body text, warm off-white cards on animated Silk/WebThreads backgrounds, rounded pill/card language. Nothing here proposes SF-style typography, iOS chrome, or a new visual language — only making the *existing* language feel more alive, consistent with how it already resists at edges, focuses on click, etc.

## Confirmed already good (no action needed)

- `SilkBackground.tsx` / `WebThreadsBackground.tsx` both already freeze to a static frame under `prefers-reduced-motion: reduce` and when the tab is hidden, via the shared `useCanvasFrameloop` hook.
- `CardNav.tsx`'s GSAP timeline is genuinely interruptible — `play()`/`reverse()` on the same timeline resumes from current progress, so rapid toggling doesn't hard-cut. It also checks reduced-motion in JS and zeroes duration/stagger.
- `ChatAssistant.tsx` already has `role="dialog"`, a Tab/Shift+Tab focus trap, Escape-to-close with focus restoration, and `aria-live="polite"` (landed in a prior branch) — not re-litigated here.
- `AuthScreen.module.css`'s `.input:focus-within` focus ring is a real, visible ring — better than most of the codebase.

---

## P0 — cheap, highest reach

### 1. No press feedback or eased hover anywhere
**Where:** systemic — `app/globals.css`, `ChatAssistant.module.css`, `CardNav.module.css`, `Onboarding.module.css`, `AuthScreen.module.css`, `theme.css`. Every hover rule found (tabs, pagination, save-toggle, settings-save, chips, pills, launcher, theme-toggle, nav menu, links) changes `background`/`color`/`border-color`/`transform` with **no `transition` property**, and **no** element anywhere declares an `:active` rule.
**Problem:** Violates the skill's most basic rule (§1): feedback should be instant on press and should ease, not snap. Right now every interactive surface either doesn't move at all on press, or jumps in a single frame on hover.
**Fix:** Add a shared pattern to the handful of interactive base classes (`.launcher`, `.theme-toggle`, `.scholarship-tabs button`, `.scholarship-save-toggle`, `.scholarship-pagination button`, `.choices button` / `.settings-chips button`, `.next`/`.back`/`.submit`/`.settings-save`, `.menu`/`.cta`):
```css
transition: background-color .15s ease, border-color .15s ease, transform .1s ease;
```
```css
&:active { transform: scale(.96); }
```
No new dependency — plain CSS, ~10 selectors. This is the single highest-leverage fix in the audit.

### 2. Highlight-glow animation not gated by reduced motion
**Where:** `app/globals.css` — `@keyframes qscout-highlight-glow` / `.scholarship-match-card.highlight-glow` (used by the chat-assistant "jump to this award" link flow in `app/scholarships/page.tsx`).
**Problem:** Every other animation in the file is covered by `@media(prefers-reduced-motion:reduce)` except this one 4s outline-fade.
**Fix:** One line — add `.highlight-glow{animation:none;outline-color:rgba(255,255,255,.95)}` (or similar static-outline fallback) inside the existing reduced-motion block in `globals.css`.

---

## P1 — moderate effort, high perceived-quality impact

### 3. Chat assistant panel has no open/close motion or spatial anchor
**Where:** `app/components/ChatAssistant.tsx:137` (`{open && <div className={styles.panel} ...>}`), `ChatAssistant.module.css`.
**Problem:** The panel is a plain React conditional mount — it appears and disappears in a single frame. No transition, no exit animation (nothing to interrupt), and no `transform-origin` anchoring it to the launcher button that opened it (skill §3 interruptibility, §7 spatial consistency).
**Fix:** Keep the panel always in the DOM (drop the `{open && ...}` guard, use `hidden`/visibility instead so focus-trap logic is unaffected), toggle a class, and animate with a short CSS transition anchored to the launcher's corner:
```css
.panel {
  transform-origin: bottom right;
  transition: opacity .2s ease, transform .2s ease;
  opacity: 0; transform: scale(.92) translateY(8px);
  pointer-events: none;
}
.panel[data-open="true"] { opacity: 1; transform: scale(1) translateY(0); pointer-events: auto; }
@media (prefers-reduced-motion: reduce) {
  .panel { transition: opacity .15s ease; transform: none; }
}
```
Plain CSS + one class toggle in the component — no new dependency needed for this fidelity level.

### 4. Theme toggle causes an abrupt, un-eased full-page recolor
**Where:** `app/theme.css` (`:root` / `:root[data-theme="light"]`, ~200 `--qc-N` variables), `app/components/ThemeToggle.tsx`.
**Problem:** Flipping `data-theme` recolors the entire page in one frame — exactly the "abrupt brightness jump" the skill calls out (§14) to avoid.
**Fix:** Don't animate all 200 variables — add a targeted, cheap cross-fade to the handful of large surfaces users actually look at while toggling:
```css
body, .scholarship-page-card, .settings-card, [class$="-panel"] {
  transition: background-color .2s ease, color .2s ease, border-color .2s ease;
}
```
Scoped to a few selectors, not a blanket `*` rule (which would fight layout transitions elsewhere). Skip for `prefers-reduced-motion`.

### 5. Onboarding's 4-step wizard has no transition between steps
**Where:** `app/components/Onboarding.tsx:77-125` (`{step === N && <div className={styles.step}>}`), `Onboarding.module.css`.
**Problem:** Step content swaps instantly with no directional cue — "Continue" and "Back" feel identical, which breaks the skill's spatial-consistency principle (§7: enter/exit should telegraph direction).
**Fix:** A small CSS-only crossfade keyed by step, using existing DM Sans/Newsreader styling untouched — no GSAP or new dependency needed for something this simple:
```css
@keyframes step-in { from { opacity: 0; transform: translateX(var(--step-dir, 12px)); } to { opacity: 1; transform: translateX(0); } }
.step { animation: step-in .22s ease-out; }
@media (prefers-reduced-motion: reduce) { .step { animation: none; } }
```
Set `--step-dir` inline to `12px` on Continue and `-12px` on Back so the direction matches the gesture. Also add `transition: background-color .15s ease` to `.progress .done` so the progress pills ease in rather than snap.

---

## P2 — worth doing, less critical

### 6. AuthScreen's mode/step swaps have the same instant-swap issue as Onboarding
**Where:** `app/components/AuthScreen.tsx` (`mode`/`step` ternaries around line 89-106).
**Fix:** Reuse the same `.step`/`step-in` pattern from item 5 rather than inventing a second one — one shared CSS class, two components.

### 7. Settings save confirmation is shown, then instantly navigated away from
**Where:** `app/settings/page.tsx:54-65` (`submit()` sets the success message, then immediately calls `router.push("/")`).
**Problem:** Not strictly a motion bug, but it fails the skill's "completion feedback" rule (§16 tactical rules) — the message exists in state for a fraction of a render before the route changes, so it's not actually perceivable.
**Fix:** Either delay the redirect briefly (`await new Promise(r => setTimeout(r, 500))` after setting the message) or stop auto-redirecting and let the visible confirmation + existing "Back to QScout" link be the way out. The second is simpler and removes a timing hack — recommended.

### 8. Scholarship tab/pagination card-grid swap has no transition
**Where:** `app/scholarships/page.tsx` (`view` state driving `.scholarship-page-list`, `paginatedCards`).
**Problem:** Switching Recommended/All/Matches/Review/Saved, or paging, replaces the entire card set in one frame.
**Fix:** Keep this cheap — a full per-card stagger-in on an 8-card paginated grid is over-animating a list the user will page through repeatedly (ponytail: YAGNI here). A single fade on the grid container is enough:
```css
.scholarship-page-list { animation: grid-fade .15s ease-out; }
@keyframes grid-fade { from { opacity: .4; } to { opacity: 1; } }
```
Keyed by `view`+`page` via a `key` prop change so React remounts the container and replays the animation. Reduced-motion: omit the animation entirely (not just shorten it).

### 9. Typography tracking is only defined for one `h1`
**Where:** `app/globals.css` — only the base `h1{letter-spacing:-1px;font-size:34px}` sets tracking. `.scholarship-page-hero h1` (49px), `.settings-hero h1` (46px), `.scholarship-check-hero h1` (48px), `.why-qscout-hero h1` (48px), and every `h2`/`h3`/card-title size have no `letter-spacing` at all; 10-13px label/meta text also has none.
**Problem:** Skill §15 — tracking is size-specific; a fixed (or absent) value is wrong somewhere, and it's most visible on the 46-49px hero headings, which are larger than the one heading that got a tracking value.
**Fix:** Extend the existing pattern rather than introduce a new one — apply `letter-spacing:-0.02em` (or similar, tuned by eye) to the large serif hero headings (`.scholarship-page-hero h1`, `.settings-hero h1`, `.scholarship-check-hero h1`, `.why-qscout-hero h1`), leave body/label text at `0` (already effectively there). Pure CSS, no font change, brand-neutral.

---

## P3 — optional polish

### 10. Bookmark/save toggle has no press feedback
**Where:** `app/scholarships/page.tsx` (`.scholarship-save-toggle`, used in `ScholarshipCard`/`CatalogueCard`).
**Fix:** Covered by item 1's shared `:active{transform:scale(.96)}` pattern — no separate work needed once item 1 lands; called out separately here only because it's the most-clicked control on the busiest page.

### 11. Native `<details>` panels (requirements, match breakdown, quick-wins) open/close instantly
**Where:** `.scholarship-details`, `.scholarship-match-breakdown`, `.scholarship-check-details` in `globals.css`.
**Problem:** Only the chevron `<svg>` rotates; content reveal is an instant native snap (a known `<details>` limitation).
**Fix:** Optional only — animating native `<details>` height requires either a grid-rows CSS trick or JS height measurement, which is more machinery than this warrants right now. Leave as-is unless it starts to feel jarring in practice; flagging for awareness, not action.

### 12. No swipe/gesture support on `CardNav`'s mobile menu
**Where:** `app/components/CardNav.tsx`.
**Note:** Not a gap — the hamburger-button pattern is appropriate here and the skill doesn't mandate gesture support everywhere. No action recommended.

---

## Summary table

| # | Priority | Component/file | Problem | Fix effort |
|---|----------|-----------------|---------|------------|
| 1 | P0 | globals.css + all module.css | No `:active`/transition on any interactive element | Small, shared CSS |
| 2 | P0 | globals.css `.highlight-glow` | Not covered by reduced-motion query | One line |
| 3 | P1 | ChatAssistant.tsx/.module.css | Panel has no open/close motion or anchor | Small CSS + class-toggle refactor |
| 4 | P1 | theme.css, ThemeToggle.tsx | Abrupt full-page recolor on toggle | Small, scoped CSS |
| 5 | P1 | Onboarding.tsx/.module.css | No transition/direction cue between steps | Small CSS keyframe |
| 6 | P2 | AuthScreen.tsx | Same instant-swap issue as #5 | Reuse #5's pattern |
| 7 | P2 | settings/page.tsx | Save confirmation invisible before redirect | Trivial logic change |
| 8 | P2 | scholarships/page.tsx | Tab/page swap has no transition | Small CSS, container-level only |
| 9 | P2 | globals.css | Tracking only set on one h1 | Small CSS, a few selectors |
| 10 | P3 | scholarships/page.tsx | Save-toggle press feedback | Covered by #1 |
| 11 | P3 | globals.css `<details>` | Native disclosure snaps open | Optional, not recommended now |
| 12 | — | CardNav.tsx | No swipe gesture | No action — not a gap |
