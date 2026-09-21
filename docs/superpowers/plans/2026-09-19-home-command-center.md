# Home Command Center Redesign — Implementation Plan

Goal: turn the signed-in, onboarded home page (`app/page.tsx`) from a name-led greeting plus
three list blocks into a results-led "scholarship command center": the number of strong matches
is the hero, followed by a daily pick, an inline one-answer-away question, three recommended
cards, upcoming deadlines, a compact "how QScout works" strip, and a closing CTA. The signed-out
teaser, auth, and onboarding paths are untouched.

Visual benchmark: `/scholarships` (`app/scholarships/page.tsx`, `app/scholarships/scholarships.module.css`)
— editorial Newsreader headlines, DM Sans body, uppercase monospace labels, hairline dividers,
glass surfaces over the shared `grainient` wash. The home page must read as the same product.

## Global Constraints

1. **No fabricated data.** Every number shown comes from real evaluations already computed in
   `app/page.tsx` (`staticEvaluated`, `catalogueEvaluated`, `findQuickWins`, saved refs,
   `deadlineRows`). No dollar totals, no percentages, no "match %", no "unlock N scholarships".
   A status-change message ("Now a strong match") is only shown when the award's recomputed
   `catalogueEvaluation(...).status` actually changed.
2. **Status vocabulary** is categorical only: `Strong match` (green, check icon), `Needs review`
   (gold, triangle-alert icon), `One answer away` (diamond icon, gold). Status is never conveyed
   by color alone — always icon + text.
3. **Tokens, not literals.** Colors come from existing `--qc-*` variables (defined in
   `app/palette.css`), aliased on `.page` in `app/page.module.css` exactly the way
   `scholarships.module.css` aliases them (`--led-*`). Home aliases (define all on `.page`):
   `--home-ink: var(--qc-2)`, `--home-muted: var(--qc-15)` (light: `var(--qc-89)`),
   `--home-hairline: var(--qc-57)` (light: `var(--qc-165)`), `--home-surface: var(--qc-78)`,
   `--home-violet: var(--qc-10)`, `--home-violet-soft: var(--qc-13)`,
   `--home-green: var(--qc-63)` (light: `var(--qc-117)`), `--home-gold: var(--qc-25)`
   (light: `var(--qc-59)`), `--home-shadow: var(--qc-76)`,
   `--home-hover: rgba(255,255,255,.045)` (light: `rgba(17,51,93,.05)`),
   `--home-tint: rgba(255,255,255,.028)` (light: `rgba(17,51,93,.03)`).
   Light-mode overrides go under `:global(:root[data-theme="light"]) .page`, same as
   `scholarships.module.css`. Radii use `var(--radius-xs|sm|md|lg|xl|pill)`.
4. **Two-Palette Rule (DESIGN.md).** Violet (`--home-violet`) is the only "act here" color:
   primary buttons, focus rings, link hovers. Green/gold only for status. The Queen's tricolor
   never colors a control.
5. **Type.** Newsreader (serif) only for headlines, award titles, and numbers. DM Sans for body,
   buttons, and controls. Labels: `ui-monospace, SFMono-Regular, Menlo, monospace`, 10–11px,
   700, uppercase, `letter-spacing: .1em`.
6. **Layering — three levels.** L1: the existing `grainient` wash (already rendered by
   `app/page.tsx`; keep it). L2: section panels — `background: var(--home-surface)`,
   `border: 1px solid var(--home-hairline)`, `border-radius: var(--radius-xl)`,
   `backdrop-filter: blur(10px)`, `box-shadow: 0 18px 40px var(--home-shadow)`. L3: items inside
   panels — `background: var(--home-tint)`, hairline border, `var(--radius-lg)`, no shadow at rest.
   Not every section is a panel: the hero, "how it works", and the final CTA sit directly on the
   wash (no panel).
7. **Width.** Content column `max-width: 1180px; margin: 0 auto;` with horizontal padding
   `clamp(16px, 4vw, 48px)` — same measure as `/scholarships`. No horizontal page scroll at any
   width ≥ 320px.
8. **Motion is enhancement only.** Everything renders in its final, visible state by default.
   Entrance/count-up animations must (a) skip entirely under
   `prefers-reduced-motion: reduce`, (b) skip when `document.visibilityState !== "visible"`
   (rAF never fires in a hidden tab — see the comment in the existing greeting
   `useLayoutEffect` in `app/page.tsx`), and (c) never delay access to content. Allowed motion:
   fade/slide 6–12px, ≤ 400ms, staggers ≤ 60ms per item; hover lift ≤ 2px; arrow nudge 3px;
   no bounce, no scale > 1.02, no constant looping animation except the sparkle shimmer
   (Task 3), which runs at most once every 8s and is disabled under reduced motion.
9. **Accessibility.** Semantic landmarks and one `h1` (the hero statement); each section has an
   `h2` (visually may be a mono label) and `aria-labelledby`. Links for navigation, buttons for
   actions. Visible `:focus-visible` ring: `outline: 2px solid var(--home-violet); outline-offset: 2px`.
   Touch targets ≥ 44px tall on mobile. No nested interactive elements.
10. **Product tour contract.** Each of these `data-tour-step` values must exist exactly once in
    the DOM on the home page whenever the home tour can run: `nav` (CardNav container — already
    there), `view-scholarships` (hero primary CTA), `today-list` (a wrapper that ALWAYS renders
    and always has content, even while the catalogue is loading/offline), `profile-card`
    (profile strip in the footer). `chat-launcher` is global and untouched.
11. **Sensitive data.** Never render financial need, residency, eligibility groups, or any
    identity answer on the home page. The profile strip shows only program and year.
12. **No new dependencies.** `gsap` and `lucide-react` are already installed; prefer CSS.
13. **Don't duplicate business logic.** Status comes from `scholarship.evaluate(...)` /
    `catalogueEvaluation(...)`; checklist from `catalogueChecklist`; questions from
    `catalogueQuestions`; quick wins from `findQuickWins`; relevance from `catalogueRelevance`;
    deadlines from `extractDeadline` + `deadlineRows`. Never reimplement these.
14. **Copy tone:** concise, confident, student-oriented, no hype. Banned phrases: "unlock your
    future", "dream scholarship", "supercharge", "AI-powered", "act now".
15. **Verification per task:** `npm run build`, `npm run lint`, `git diff --check`, and
    `npx tsx scripts/check-home-actions.mts` must all pass. Each task commits its own work.

## File structure

- `app/lib/home-actions.ts` — pure helpers (extended in Task 1).
- `scripts/check-home-actions.mts` — self-check (extended in Task 1).
- `app/components/CardNav.tsx`, `app/components/CardNav.module.css` — desktop links (Task 2).
- `app/components/home/home.module.css` — shared styles for all home section components.
- `app/components/home/MatchHero.tsx` (Task 3)
- `app/components/home/TodaysPick.tsx`, `app/components/home/RecommendedCards.tsx` (Task 4)
- `app/components/home/OneAnswerAway.tsx` (Task 5)
- `app/components/home/UpcomingDeadlines.tsx`, `app/components/home/HowItWorks.tsx` (Task 6;
  `HowItWorks.tsx` also exports the `FinalCta` component)
- `app/page.tsx`, `app/page.module.css` — data derivation + composition.
- `CLAUDE.md` — docs (Task 7).

Section components are presentational: `app/page.tsx` computes all data and passes props in.
The single exception is `OneAnswerAway`, which owns its queue/answer UI state but receives the
write callback from the page.

---

## Task 1: Pure home helpers

**Files:** `app/lib/home-actions.ts`, `scripts/check-home-actions.mts`

Keep every existing export working (`deadlineRows`, `quickWinRows`, `newMatchRows`,
`subheadCount`, `MAX_ROWS`, `ActionRow`, `SavedAwardInput`, `QuickWinInput`) and keep every
existing check passing. Add:

```ts
import type { EvaluationStatus } from "./scholarships-data";
import { catalogueChecklist, catalogueQuestions, type CatalogueAward, type ChecklistItem, type ScholarshipContext } from "./catalogue-matching";

export type HomeAward = {
  key: string;                 // "static:<id>" | "catalogue:<id>"
  kind: "static" | "catalogue";
  id: string;
  title: string;
  section: string;             // static: scholarship.label; catalogue: award.section
  value: string | null;        // static: scholarship.value; catalogue: null (no published amount field)
  status: EvaluationStatus;
  relevance: number;           // catalogue: catalogueRelevance(); static: 0
  reasons: string[];           // human "why" lines (see matchReasons); static: [evaluation.reason]
  evidence: string | null;     // first met checklist item's evidence sentence (catalogue), else null
  unresolved: number;          // catalogue: checklist items with status !== "met"; static: 0
  href: string;                // match: highlight link; review: eligibility link (see below)
  sourceUrl: string | null;    // official page (catalogue award.sourceUrl / static sourceUrl ?? null)
};
```

1. `rankHomeAwards(awards: HomeAward[]): HomeAward[]` — drops `status === "not-eligible"`;
   sorts `match` before `review`; within a status, `relevance` descending, then `title`
   ascending (`localeCompare`). Returns a new array.
2. `pickOfTheDay(ranked: HomeAward[], today: Date): HomeAward | null` — candidates are the first
   5 `match` awards of `ranked`; `null` if none. Index = `dayNumber % candidates.length` where
   `dayNumber = Math.floor(Date.UTC(y, m, d) / 86_400_000)` using `today`'s local
   `getFullYear/getMonth/getDate`. Same date → same pick; next day → next candidate.
3. `recommendedAwards(ranked: HomeAward[], excludeKey: string | null, count = 3): HomeAward[]` —
   first `count` of `ranked` whose key !== `excludeKey`.
4. `SIGNAL_REASONS: Record<string, string>` and `matchReasons(checklist: ChecklistItem[]): string[]`
   — one line per checklist item with `status === "met"`, in checklist order, mapped via:
   - `program`: "Your program fits the field described"
   - `year`: "Your year of study fits"
   - `academic`: "Your academic standing fits"
   - `need`: "Financial-need criteria align with your profile"
   - `residency`: "The citizenship or residency condition fits"
   - `identity`: "An eligibility group you shared fits"
   - `impact`: "You confirmed the involvement described"
   - `experience`: "You confirmed the experience described"
   Unknown signals are skipped.
5. `export type QuestionCard = { awardKey: string; awardId: string; title: string; questionId: string; label: string; evidence: string; options: { value: string; label: string }[] }`
   and `questionQueue(awards: CatalogueAward[], context: ScholarshipContext, answersByAward: Record<string, Record<string, string>>): QuestionCard[]`
   — for each award in the given order: `checklist = catalogueChecklist(award, context, answersByAward[award.id] ?? {})`;
   keep it only if exactly ONE item has `status !== "met"`; find that item's question in
   `catalogueQuestions(award)` by `signal`; emit `{ awardKey: "catalogue:"+id, awardId: id, title, questionId: question.id, label: question.label, evidence: item.evidence, options: question.options }`.
   Skip if the question isn't found.
6. `answerOutcome(before: EvaluationStatus, after: EvaluationStatus, remaining: number): { tone: EvaluationStatus; text: string }`
   - `after === "match" && before !== "match"` → `{ tone: "match", text: "Now a strong match." }`
   - `after === "not-eligible"` → `{ tone: "not-eligible", text: "This one doesn’t look like a fit, so it’s off your list." }`
   - `after === "match"` (unchanged) → `{ tone: "match", text: "Still a strong match." }`
   - otherwise (review): `remaining === 0` → `"Still needs review — its full description needs a manual look."`;
     `remaining === 1` → `"Still needs review — 1 condition left on its eligibility check."`;
     else `` `Still needs review — ${remaining} conditions left on its eligibility check.` ``;
     tone `"review"`.
7. Deadlines: add to `SavedAwardInput` an optional `tag?: string`. Add a new export
   `export type DeadlineRow = ActionRow & { date: Date; daysLeft: number; tag?: string }` and make
   `deadlineRows` return `DeadlineRow[]` (it already computes `date` and `days`; `daysLeft` =
   that `days` value; pass `tag` through). The existing `detail` string is unchanged.
8. `formatDeadlineChip(date: Date): { month: string; day: string }` — `month` = 3-letter
   uppercase English month (`"SEP"`), `day` = day of month without padding (`"28"`), using
   the date's local fields.

Self-check additions (`scripts/check-home-actions.mts`, same `check(name, condition)` style):
ranking order (match before review, relevance desc, title tiebreak, not-eligible dropped);
`pickOfTheDay` is stable for the same date, advances on the next day, returns `null` with no
matches, and only considers the first 5 matches; `recommendedAwards` excludes the pick and caps
at 3; `matchReasons` maps met items only and skips unknown signals; `answerOutcome` covers all
five branches with the exact strings above; `deadlineRows` returns `daysLeft` and passes `tag`
through; `formatDeadlineChip(new Date(2026, 8, 28))` → `{ month: "SEP", day: "28" }`.
For `questionQueue`, build two tiny synthetic `CatalogueAward` objects (use `emptyContext` from
`catalogue-matching`) — one whose details contain exactly one unmet signal (e.g. a sentence with
"leadership" only) and one with none — and assert only the first yields a card whose
`questionId` ends with `-impact`. If a synthetic fixture turns out to resolve differently than
expected, inspect `catalogueChecklist` output and adjust the fixture wording, not the helper.

Commit: `feat(home): add ranking, pick, question-queue helpers`.

---

## Task 2: Desktop navigation in CardNav

**Files:** `app/components/CardNav.tsx`, `app/components/CardNav.module.css`

`CardNav` is only rendered by the home page. Change its top bar:

- Brand link: `href="/"` (currently `#digest`, which points nowhere), keep `aria-label="QScout home"`.
- Desktop (≥ 761px): the hamburger button STAYS visible at the left as a secondary "more" menu (it still opens the tricolor cards, which hold Why QScout, Terms & Privacy, General answers), brand next to it, and a `<ul>` of inline
  links is shown: `Scholarships` → `/scholarships`, `Saved` → `/scholarships?view=saved`,
  `Profile` → `/settings`; followed by a primary CTA link `Explore matches →` →
  `/scholarships?view=matches` styled as a violet button (`background: var(--qc-10)`, white text,
  `var(--radius-sm)`, DM Sans 600 14px, padding `9px 16px`, arrow nudges 3px right on hover).
  The old `Why QScout` top-bar CTA is removed (it stays reachable inside the expanded card menu,
  which already contains it under "Your profile"). Layout: menu button + brand left, links + CTA right.
  Links: DM Sans 500 14px, muted color, hover → full ink color; `:focus-visible` violet ring.
- Mobile (≤ 760px): unchanged behaviour — hamburger + brand; inline links hidden. The GSAP
  expand/collapse logic and the three tricolor cards are unchanged.
- Keep `data-tour-step="nav"` on the container, exactly once.
- Use `next/link` `Link` for the new internal links.

Check `CardNav.module.css` for the existing top-bar grid (brand is currently centred between
menu and CTA) and adapt it so the desktop layout doesn't leave the brand centred with nothing
left of it. Verify at 1440/1024/768 (inline links) and 390 (hamburger) that nothing overlaps.

Commit: `feat(nav): expose desktop links in home nav`.

---

## Task 3: Data derivation + MatchHero

**Files:** `app/page.tsx`, `app/page.module.css`, `app/components/home/home.module.css` (create),
`app/components/home/MatchHero.tsx` (create)

### 3a. Page data (in `app/page.tsx`)

Keep all existing loading effects (auth, profile, answers, catalogue fetch, saved refs,
seen-matches diff) and the teaser/auth/onboarding branches exactly as they are. Add:

- `staticEvaluated` items additionally keep the full `evaluation` (not just status).
- `homeAwards: HomeAward[]` (memo) built from static + catalogue:
  - static: `{ key: "static:"+id, kind: "static", id, title, section: scholarship.label, value: scholarship.value, status, relevance: 0, reasons: [evaluation.reason], evidence: null, unresolved: 0, href: status === "match" ? highlightHref("static", id) : "/eligibility?kind=static&id="+encodeURIComponent(id), sourceUrl: scholarship.sourceUrl ?? null }`
  - catalogue: `checklist = catalogueChecklist(award, context, catalogueAnswers[award.id] ?? {})`;
    `{ key: "catalogue:"+id, kind: "catalogue", id, title, section: award.section, value: null, status, relevance: catalogueRelevance(award, context), reasons: matchReasons(checklist), evidence: checklist.find(i => i.status === "met")?.evidence ?? null, unresolved: checklist.filter(i => i.status !== "met").length, href: status === "match" ? highlightHref("catalogue", id) : eligibilityHref(id), sourceUrl: award.sourceUrl }`
  - Only compute the checklist for non-`not-eligible` awards (it's discarded otherwise).
- `ranked = rankHomeAwards(homeAwards)`, `pick = pickOfTheDay(ranked, today)`,
  `recommended = recommendedAwards(ranked, pick?.key ?? null)`.
  `today` is a `Date` captured once per mount (`useState(() => new Date())`).
- Counts: `strongCount = matchKeys.length` (existing), `reviewCount` (existing),
  `oneAwayCount = quickWinAwards.length`, `savedCount = savedRefs.length`,
  `totalRoutes = scholarships.length + catalogue.length`.
- Remove the old greeting `h1`, subhead, tally, the three `<section className={styles.block}>`
  blocks and their `ActionRows` helper, and the now-unused `useLayoutEffect` greeting entrance
  + its refs. `quickWinRows`/`subheadCount` imports may become unused — remove unused imports
  (the helpers themselves stay exported). Keep `ProductTour` mounted with the same props.
- Remove the old `.greeting/.subhead/.tally*/.block*/.row*/.allClear` rules from
  `app/page.module.css` once unused; `.page` gets the full token alias set from Global
  Constraint 3; `.shell` becomes `max-width: 1180px`, padding-top `104px` (desktop) /
  `88px` (≤ 620px) to clear the fixed nav, with vertical gap between sections
  `clamp(40px, 6vw, 72px)` (use a flex column with `gap`).

### 3b. `MatchHero` component

Props: `{ greeting: string; name: string; program: string; year: string; status: "loading" | "ready" | "offline"; strongCount: number; reviewCount: number; oneAwayCount: number; savedCount: number; totalRoutes: number; catalogueUpdated: string | null; newMatches: ActionRow[]; hasQuestion: boolean }`.

Layout: a two-column grid on ≥ 1024px (`minmax(0, 7fr) minmax(0, 4fr)`, gap 48px, aligned end);
single column below.

Left column (no panel — sits on the wash):
1. Eyebrow (mono label): `` `${greeting.toUpperCase()}, ${name.toUpperCase()}` `` followed by a
   `✦` span (`aria-hidden`) that shimmers (opacity 1 → .45 → 1 and rotate 0 → 20deg → 0 over
   1.2s, then idle; animation cycle 9s, `animation-delay: 2s`; disabled under reduced motion).
2. `h1` (the page's only h1), three states:
   - **ready/offline with `strongCount > 0`:** a numeral span (Newsreader 600,
     `font-size: clamp(88px, 15vw, 176px)`, `line-height: .86`, `letter-spacing: -.04em`,
     tabular nums, `display: block`) showing `strongCount`, then a statement span (Newsreader
     500, `clamp(28px, 4.2vw, 48px)`, `line-height: 1.08`, `letter-spacing: -.02em`,
     `text-wrap: balance`): `"scholarships look promising."` (singular: `"scholarship looks promising."`).
   - **ready/offline with `strongCount === 0`:** statement only, same statement style but
     `clamp(36px, 5.6vw, 64px)`: `"Let’s narrow things down."`
   - **loading:** statement style: `"Checking your funding routes…"`.
3. Sub line (DM Sans 15–16px/1.55, muted, max 56ch):
   - ready, strong > 0: `` `QScout checked ${totalRoutes} funding routes against your ${profileLabel} profile.` ``
     where `profileLabel` = `` `${program} · Year ${year}` `` when both set, else omitted
     (`"...against your profile."`).
   - ready, strong === 0: `` `${reviewCount} ${reviewCount === 1 ? "opportunity still needs" : "opportunities still need"} review — a few answers could sort them.` ``
   - offline: `"QScout couldn’t reach the Queen’s catalogue just now, so these counts cover QScout’s featured routes only. Reload to try again."`
   - loading: `"Comparing your profile with the published Queen’s requirements."`
4. Primary CTA (violet button, `data-tour-step="view-scholarships"`, arrow nudges 3px on hover):
   strong > 0 → `` `Explore my ${strongCount} ${strongCount === 1 ? "match" : "matches"}` `` → `/scholarships?view=matches`;
   strong === 0 and `hasQuestion` → `"Improve my matches"` → `#one-answer`;
   otherwise → `"Browse every funding route"` → `/scholarships`. Always rendered (tour target),
   including during loading (then `"View my scholarships"` → `/scholarships`).
5. Stat row (hidden while loading): four links, each `<a>` = serif numeral (22px, 600,
   tabular) + DM Sans 13.5px muted label, separated by `·` (`aria-hidden`):
   `Strong matches` → `/scholarships?view=matches`, `To review` → `/scholarships?view=review`,
   `One answer away` → `#one-answer`, `Saved` → `/scholarships?view=saved`. Omit the
   "One answer away" item when `oneAwayCount === 0`. Wraps cleanly on mobile.
6. New since last visit (only when `newMatches.length > 0`): one line, mono label
   `NEW SINCE YOUR LAST VISIT ✦` then up to 3 comma-separated title links (their `href`), then
   `+N more` text if more.

Right column (≥ 1024px only visible as a side panel; on smaller widths it's rendered after the
left column as a compact row — or hidden below 620px): a small L2 "scan receipt" panel,
all-monospace 11px, rows separated by hairlines, each row `LABEL ........ VALUE` via a
flex row with `justify-content: space-between`:
`QSCOUT / MATCH ENGINE` (header row, no value) · `PROFILE SCANNED` → `✓` · `ROUTES CHECKED` →
`totalRoutes` · `STRONG MATCHES` → `strongCount` · `TO REVIEW` → `reviewCount` ·
`CATALOGUE UPDATED` → `catalogueUpdated` (omit row when null). While loading, values show `—`.
Give it `aria-label="Match summary"` and render as a `<dl>`.

Count-up: when `status` first becomes `"ready"` and `strongCount > 0`, animate the numeral from
0 to `strongCount` over 700ms (ease-out) via `requestAnimationFrame`, obeying Global
Constraint 8 (the rendered text defaults to the final value; animation only when motion
allowed and tab visible; cancel on unmount). Hero children fade/slide up 10px with a 60ms
stagger on mount (CSS keyframes, `animation-fill-mode: backwards`).

### 3c. Composition in this task

Render, inside `<main className={styles.page}>`: the grainient div (unchanged), `<CardNav />`,
then `.shell` containing `<MatchHero .../>`, then a `<div data-tour-step="today-list">` wrapper
(it must always have visible content: until Tasks 4–6 fill it, render the existing
`statusLine` paragraph when loading/offline, otherwise a one-line placeholder link
`"Browse every funding route →"` to `/scholarships`), then the existing footer
(`data-tour-step="profile-card"`, program · Year · Edit →, catalogue updated) restyled with
the new tokens. Update `HOME_TOUR_STEPS[3]` body to:
`"Today’s pick, questions that are one answer away, recommendations, and upcoming deadlines collect here."`

Commit: `feat(home): results-led match hero`.

---

## Task 4: Today's pick + recommended cards

**Files:** `app/components/home/TodaysPick.tsx`, `app/components/home/RecommendedCards.tsx`,
`app/components/home/home.module.css`, `app/page.tsx`

Shared: a `StatusBadge` (define in `RecommendedCards.tsx` and export it, reused by
`TodaysPick` and later `OneAnswerAway`): inline-flex, mono 10px 700 uppercase `.1em`, icon 13px +
text; `match` → green `Check` + "Strong match"; `review` → gold `TriangleAlert` + "Needs review";
optional `oneAway` flag → gold `Diamond` + "One answer away". Icons `aria-hidden`; text is real.

### TodaysPick (props `{ award: HomeAward }`; page renders it only when `pick` is non-null)

L2 panel, `aria-labelledby` on an `h2` whose visible text is the mono label `QSCOUT PICK · TODAY`.
A 1px top accent line: `linear-gradient(90deg, #11335D, #EEBD31, #9D1939)` at `opacity: .7`,
inset from the corners (brand moment — allowed by DESIGN.md; never on a control).
Inside: two-column on ≥ 860px (`minmax(0, 1.3fr) minmax(0, 1fr)`, gap 40px), stacked below.
- Left: `StatusBadge` (match); `section` as mono muted label; title (Newsreader 600,
  `clamp(26px, 3.2vw, 36px)`, line-height 1.1, `text-wrap: balance`); `value` line (DM Sans 14px,
  ink) when non-null; actions row: primary violet link `See why you match →` (`award.href`) and,
  when `sourceUrl`, a ghost link `Official page` + `ArrowUpRight` icon (`target="_blank"`,
  `rel="noreferrer"`, visually indicates external).
- Right: mono label `WHY QSCOUT PICKED THIS`, then `<ul>` of up to 4 `reasons` each with a green
  `Check` (aria-hidden); when `evidence` is non-null, below the list a quoted block:
  `Published wording: “{evidence}”` — DM Sans 13px italic muted, left hairline border 2px,
  padding-left 12px, clamped to 4 lines (`-webkit-line-clamp`).

### RecommendedCards (props `{ awards: HomeAward[] }`; hidden when empty)

Section with header row: `h2` mono label `RECOMMENDED FOR YOU` left; right a link
`View all matches →` → `/scholarships?view=matches`.
Grid: 3 columns ≥ 900px (gap 16px, `align-items: stretch`); below 900px a horizontal
scroll-snap row (`display: grid; grid-auto-flow: column; grid-auto-columns: minmax(260px, 82%);
overflow-x: auto; scroll-snap-type: x mandatory;` cards `scroll-snap-align: start`; hide
scrollbar only visually is NOT required — keep native scrollbar; the row itself must not cause
page-level horizontal overflow — give it negative inline margin equal to the shell padding and
matching padding so cards bleed to the viewport edge cleanly).
Each card is ONE `<Link href={award.href}>` (L3 surface but slightly stronger:
`background: var(--home-surface)`, hairline border, `var(--radius-lg)`, padding 20px, flex
column, min-height 220px) containing: `StatusBadge` (review cards with `unresolved <= 2` and
`unresolved > 0` use the `oneAway` variant); `section` mono muted (1 line, ellipsis);
title Newsreader 600 20px/1.2, clamped to 3 lines; `value` when non-null (DM Sans 13.5px);
detail line (DM Sans 13px muted): match → `reasons[0] ?? "Your profile aligns with the main requirements."`;
review → `unresolved === 1 ? "1 condition left to check" : unresolved > 1 ? `${unresolved} conditions left to check` : "Needs a manual look at the full details"`;
footer pinned to bottom (`margin-top: auto`): action text `Why you match` (match) /
`Check eligibility` (review) + `ArrowRight` 14px that translates 3px on card hover.
Hover: `translateY(-2px)`, border color → `color-mix(in srgb, var(--home-violet) 45%, var(--home-hairline))`,
shadow `0 12px 30px var(--home-shadow)`; transition 160ms. Cards enter with a 40ms stagger.
Card `aria-label` not needed (content is the label); ensure the status text is inside the link.

Wire both into `app/page.tsx` inside the `today-list` wrapper, order: TodaysPick, (Task 5 slot),
RecommendedCards. While the catalogue is loading, the wrapper still shows the status line.
Recommended/pick may use static awards alone when offline.

Commit: `feat(home): today's pick and recommended cards`.

---

## Task 5: Interactive "One answer away"

**Files:** `app/components/home/OneAnswerAway.tsx`, `app/components/home/home.module.css`,
`app/page.tsx`

### Page wiring
- `queueSource = questionQueue(rankedQuickWins, context, catalogueAnswers)` where
  `rankedQuickWins` = `quickWinAwards` sorted by `catalogueRelevance(award, context)` desc.
- Snapshot the queue ONCE when `catalogueStatus` first becomes `"ready"` (store the
  `QuestionCard[]` in state), so answering doesn't reshuffle it.
- `answerQuestion(awardId: string, questionId: string, value: string)`: read the current
  `qscout-scholarship-catalogue-answers` object fresh from `localStorage` via `readJson`, set
  `[awardId][questionId] = value`, write it back with `JSON.stringify`, and
  `setCatalogueAnswers(next)`. Wrap storage access in try/catch (still update state if storage
  throws). This is the same store and key shape `/eligibility` writes (`app/scholarship-check/page.tsx`
  uses `${award.id}-${signal}` question ids namespaced under the award id) — verify that shape
  in that file before writing, and match it exactly.
- Pass to the component: `queue`, `oneAwayCount` (= `quickWinAwards.length`),
  `statusOf(awardId)` → the live `catalogueEvaluation(...).status` from `catalogueEvaluated`,
  `unresolvedOf(awardId)` → live unresolved checklist count from `homeAwards`, `onAnswer`,
  and `fallback` = first 3 `quickWinAwards` as `{ title, href: eligibilityHref(id) }` for the
  empty-queue case.
- Render nothing when `oneAwayCount === 0`.

### Component
L2 panel, `id="one-answer"` (hero anchor target), `aria-labelledby` an `h2`.
Header: mono label `◇ ONE ANSWER AWAY` (the ◇ is a lucide `Diamond` icon, aria-hidden) left;
right mono muted `` `${oneAwayCount} awards` ``.
Lede (Newsreader 500, `clamp(22px, 2.6vw, 30px)`, balance):
`` `${oneAwayCount} ${oneAwayCount === 1 ? "award is" : "awards are"} one or two answers from a clearer result.` ``
Supporting line (DM Sans 14px muted): `"Answer here and QScout re-checks the award instantly. Your answer stays on this device."`

Current question (L3 card), for `queue[index]`:
- mono muted: `` `FOR · ${card.title.toUpperCase()}` `` (clamp 2 lines).
- question: `card.label` (DM Sans 600 17px/1.4, ink).
- evidence: `Published wording: “{card.evidence}”` (same quote style as TodaysPick; clamp 4 lines).
- answer buttons from `card.options` (Yes / No / I’m not sure): pill buttons, min-height 44px,
  hairline border, DM Sans 500 14px; hover → violet border; `:focus-visible` violet ring.
  Wrapped in `role="group"` with `aria-label` = the question label.

After a click: record `before = statusOf(awardId)` at click time, call `onAnswer`, then show
the outcome using `answerOutcome(before, statusOf(awardId) [after re-render], unresolvedOf(awardId))`
— compute the outcome in render from the stored `before` + live values, not in the click
handler (state updates are async). Outcome block replaces the buttons: tone icon
(`Check` green / `TriangleAlert` gold / `CircleHelp` muted) + text, in an `aria-live="polite"`
region; for `match` tone add a `StatusBadge` and a small link `See it in your matches →`
(highlight href for the award). Then actions: `Next question →` (button, violet ghost) when
more cards remain, and `Open full check` link (`/eligibility?kind=catalogue&id=...`).
Outcome transition: 220ms fade + 6px rise (reduced-motion: none). Move focus to the outcome
text on answer (tabIndex -1) so keyboard/screen-reader users land on the result.

Progress (bottom, mono 11px muted): `` `${answeredCount} answered here · ${remaining} left in this queue` ``
plus a thin 2px progress bar (`var(--home-violet)` fill on `var(--home-hairline)` track,
`role="progressbar"` with `aria-valuenow/min/max`), where progress = `answeredCount / queue.length`.

Queue exhausted: `"That’s every single-answer check for now."` + link `Review the rest →`
(`/scholarships?view=review`). Queue empty from the start (all quick wins have 2 unresolved):
show `fallback` as up to 3 compact rows (title + `Check eligibility →`) linking to `/eligibility`.

Honesty rules (Global Constraint 1): never promise a match before answering; outcome text only
from `answerOutcome`.

Place it in the `today-list` wrapper between TodaysPick and RecommendedCards. The hero's
`hasQuestion` prop = `queue.length > 0`.

Commit: `feat(home): interactive one-answer-away question`.

---

## Task 6: Upcoming deadlines, how it works, final CTA, footer

**Files:** `app/components/home/UpcomingDeadlines.tsx`, `app/components/home/HowItWorks.tsx`,
`app/components/home/home.module.css`, `app/page.tsx`, `app/page.module.css`

### Deadline data (page)
Candidates = saved awards (existing `savedWithDeadlines` logic, tag `"Saved"`) ∪ strong-match
awards from `homeAwards` (status `match`) whose deadline text is extractable (static:
`extractDeadline(`${application} ${requirements.join(" ")}`)`; catalogue: `extractDeadline(award.details)`),
tag `"Strong match"`; de-duplicate by key (saved wins, but if it's also a match use tag
`"Saved · Strong match"`). Feed to `deadlineRows(candidates, today)`; show the first 5.

### UpcomingDeadlines (props `{ rows: DeadlineRow[]; total: number }`)
L2 panel, `h2` mono `UPCOMING DEADLINES`; right side summary (DM Sans 13px muted):
`closingThisWeek = rows.filter(r => r.daysLeft <= 7).length`; if > 0:
`` `${closingThisWeek} ${closingThisWeek === 1 ? "closes" : "close"} this week` `` else
`` `${total} coming up` ``.
Rows (each one `<Link href={row.href}>`): grid `64px minmax(0,1fr) auto`, padding 14px 0,
hairline dividers; date chip = `formatDeadlineChip(row.date)` → month mono 10px muted over day
Newsreader 600 26px; middle: title Newsreader 600 17px (clamp 2 lines) + DM Sans 12.5px muted
`daysLeft === 0 ? "Due today" : daysLeft === 1 ? "1 day left" : `${daysLeft} days left``;
right: `tag` as mono 10px label + `ArrowRight` 14px. Hover: `--home-hover` background, arrow
nudge. No red, no flashing — `daysLeft <= 7` rows only get the gold color on the countdown text.
Footnote (DM Sans 12px muted): `"Dates are read from each award’s published description. Confirm on the official page."`
Empty (`rows.length === 0`): keep the panel, one muted line:
`"No deadlines QScout could confidently read for your matches or saved awards yet."`
Only render the panel at all when `catalogueStatus !== "loading"`.

### HowItWorks + FinalCta (`HowItWorks.tsx`, two named exports; no panels — on the wash)
HowItWorks props `{ totalRoutes: number; strongCount: number }`. `h2` mono `HOW QSCOUT WORKS`.
Three steps in a 3-col grid (≥ 860px; stacked below, compact), each: numeral `01/02/03`
Newsreader 600 32px muted, title mono 11px 700 ink, body DM Sans 14px/1.5 muted (max 34ch):
- `01` `TELL QSCOUT ABOUT YOU` — "Program, year, funding circumstances, and the criteria scholarships actually ask about."
- `02` `QSCOUT CHECKS THE FINE PRINT` — "Your answers are compared against each award’s published Queen’s requirements."
- `03` `YOU DECIDE WHAT’S WORTH IT` — "Strong matches, awards that need a look, and what to do next."
Below, a single pipeline line (mono 11px, hairline connectors between items, wraps on mobile):
`YOU` → `` `${totalRoutes} FUNDING ROUTES` `` → `` `${strongCount} STRONG ${strongCount === 1 ? "MATCH" : "MATCHES"}` `` (use `ArrowRight` icons aria-hidden between; hide the pipeline while loading).

FinalCta props `{ strongCount: number; reviewCount: number }`: centered block, max-width 640px:
Newsreader 600 `clamp(28px, 4vw, 44px)`: `"You’ve already done the hard part."`;
DM Sans 15px muted: `"QScout checked the catalogue. Now see what’s worth your time."`;
mono 11px: `` `${strongCount} strong ${strongCount === 1 ? "match" : "matches"} · ${reviewCount} to review` ``;
violet button `Explore my scholarships →` → `/scholarships`.

### Footer
Keep `data-tour-step="profile-card"`. Row: `{program || "Program not set"} · Year {year || "—"} · Edit profile →`
(→ `/settings`) left; right `Catalogue updated {date}` when known. Second line, DM Sans 12px
muted: `"QScout is built for Queen’s students and isn’t affiliated with Queen’s University. Official award pages have the final word."`

Final order inside `.shell`: MatchHero → `today-list` wrapper [status line (loading/offline) →
TodaysPick → OneAnswerAway → RecommendedCards → UpcomingDeadlines] → HowItWorks → FinalCta → footer.
The `today-list` wrapper must still contain visible content in every state (status line while
loading; if catalogue ready and pick, queue, recommended are all empty, the deadlines panel
always renders, so it's non-empty).

Responsive pass for the whole page at 1440, 1024, 768, 390: no horizontal overflow; headings
≤ 3 lines at 390px; section gaps shrink to ~40px on mobile; hero scan-receipt hidden < 620px.

Commit: `feat(home): deadlines, how-it-works, closing CTA`.

---

## Task 7: Documentation

**Files:** `CLAUDE.md`

Update to match the shipped code: `app/page.tsx` row in Key files (the home command center:
match hero, today's pick, one-answer-away question, recommended cards, upcoming deadlines,
how it works, closing CTA); add rows for each `app/components/home/*` file and
`home.module.css`; update the `app/lib/home-actions.ts` row with the new helpers; update the
`CardNav.tsx` row (desktop inline links, hamburger only ≤ 760px); update the Guided product tour
paragraph describing `HOME_TOUR_STEPS` targets; update verification step 23 to cover: the hero
count equals the strong-match count on `/scholarships`, answering a one-answer-away question
writes `qscout-scholarship-catalogue-answers` and the outcome text matches the recomputed
status, the pick is stable across reloads on the same day, and zero-match/loading/offline states.
Also note in the one-answer-away description that answers are written to the same device-local
store `/eligibility` uses. Keep edits surgical — don't rewrite unrelated sections.

Commit: `docs: document home command center`.
