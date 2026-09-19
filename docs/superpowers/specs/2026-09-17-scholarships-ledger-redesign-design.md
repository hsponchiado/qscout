# `/scholarships` redesign: The Ledger

Date: 2026-09-17
Status: approved (user delegated approval; see "Decisions taken without a round trip")

## Problem

`/scholarships` works but looks templated. Read against the rest of the product it
opts out of QScout's own visual system:

- Two stacked eyebrow labels ("BUILT FOR QUEEN'S STUDENTS • SCHOLARSHIP MATCHES",
  "PERSONALIZED ELIGIBILITY CHECK") and a decorative `✦` in the `h1`.
- A three-tile stat row — the hero-metric template — carrying three numbers that
  would read better as one sentence.
- A grid of identical rounded cards, each one a stack of `label: value` paragraphs
  at the same size, weight and colour, so nothing in a card is more important than
  anything else in it.
- Nested containers: page panel → award card → evidence box → `<details>`. Depth is
  spent on boxes rather than on meaning.
- `Sparkles` used as the icon for every evidence line, plus an amber "Needs review"
  badge on essentially every card, so neither carries signal.
- Grid stretch leaves tall empty gaps under short cards.

DESIGN.md already names the product's north star: *"The Registrar's Glass Ledger."*
The current page is the one surface that does not look like a ledger.

## Direction

**Amplify the system QScout already owns rather than introduce a new one.** No new
colour, face, or primitive: Ledger Violet stays the only interactive accent, the
Queen's tricolour stays identity-only (Silk background, unchanged), Newsreader stays
display-only, DM Sans stays functional.

The page becomes an actual ledger:

- **Rows, not cards.** Awards are hairline-separated rows in a single column. No
  award-level box, no nested card, no per-card shadow. Depth comes from the one
  glass panel the rows sit on.
- **A left index rail.** Filters, search, counts and catalogue provenance move into a
  sticky rail, replacing the stat trio and the horizontal pill row. The page stops
  being four stacked full-width bands.
- **Typographic hierarchy inside a row.** Newsreader at real size for the award
  title and for the money, DM Sans muted for section and evidence, mono for the
  category label. A row's importance is legible from its type, not from a badge.
- **Status as a mark, not a banner.** One glyph in a 1px-ruled left gutter, colour-coded
  green / gold / muted, with the evidence sentence beside it. The status word stays,
  as a small label, but stops being the loudest thing in the row.
- **One authored motion moment.** Rows rise and fade in a short stagger when the page
  or filter changes; the expand/collapse is height + opacity. Everything else is still.
  Both are disabled under `prefers-reduced-motion`.

### The skeleton test

With all copy removed the page still reads as: an index on the left, a ruled ledger
on the right, each entry carrying a status mark, a title, and a right-hand money/score
column. The structure states what the page is without the words.

## Scope

**In scope:** `app/scholarships/page.tsx` markup and its new stylesheet
`app/scholarships/scholarships.module.css`, plus the wording of
`SCHOLARSHIPS_TOUR_STEPS` where the redesign renames what a step points at.

**Out of scope, must not change:** every other route; `app/globals.css` (its
`scholarship-*` rules are still used by `/scholarship-check` and must stay);
`app/lib/*`; data flow, matching, persistence, auth; `pageSize` (stays 8);
the `/api` routes; Supabase schema.

## Feature parity contract

Every behaviour below exists today and must still work, unchanged, after the redesign.
This list is the acceptance checklist.

1. Silk background (`#11335D`, speed 5, scale 1, noiseIntensity 1.5, rotation 0).
2. "Back to QScout" link and the logo link to `/`.
3. Five filters — Recommended for you, All routes, Strong matches, Needs review,
   Saved — each with its live count, single-select, and resetting to page 1.
4. Search input, `aria-label="Search scholarships"`, filtering both static and
   catalogue awards, resetting to page 1, and overriding the filter (a non-empty
   search shows matches from every view, as today).
5. Catalogue status line: loading / `N awards loaded … · updated <date>` / offline.
6. Totals: strong matches, to review, funding routes, recommended count, saved count.
7. Quick-wins notice for signed-in users with quick wins: count sentence, expandable
   list of up to 5 links to each award's eligibility check, dismiss button.
8. Product tour: exactly one `data-tour-step` element for each of `summary`, `tabs`,
   `search`, `card`; `card` on the first rendered row only; `autoStart`, `seenOverride`,
   `onSeenChange` and the "Show me around" trigger all behave as today.
9. Static award row: category label, title, summary, save toggle, status, value,
   application, evidence reason, official link (match only), eligibility link
   (review only, when questions exist), requirements list.
10. Catalogue award row: section, title, first two requirement sentences, save toggle,
    status, evidence reason, match score + confidence + eligibility phrase + the
    met/flagged/unknown checklist, official link (match only), eligibility link
    (review only, when questions exist), full published details.
11. Saved tab only: the extracted deadline line, and "Add to calendar" when — and
    only when — the deadline resolves to a real date.
12. Save toggle: optimistic, reverts on failure, shows the signed-out hint with a
    sign-in link, shows the error hint on failure.
13. Saved-tab ordering by deadline then status; every other view orders match →
    review → not eligible.
14. Pagination with 8 per page, Previous/Next disabled at the ends, current position
    shown, and the scroll-to-top on view/page change.
15. Empty state, worded per view (saved vs. other).
16. Unresolved saved awards: explanation plus "Remove from saved".
17. Deep link `?highlight=<id>&highlightKind=<kind>`: switch to All routes, page to
    the right page, scroll the row into view, focus it, glow for 4s, and suppress the
    tour's auto-start.
18. `?view=` deep links for all five views.
19. "Edit general answers" link to `/scholarship`.
20. The non-affiliation / accuracy disclaimer.
21. Every row keeps `id="card-{kind}-{id}"` and `tabIndex={-1}` (the highlight and
    focus logic depends on both).

## Layout

```
┌──────────────────────────────────────────────────────────────┐
│  ← Back to QScout                                   [wordmark]│
│                                                               │
│  Find funding that fits                      (Newsreader 48)  │
│  One-line lede.                                               │
│  12 strong matches · 95 to review · 166 funding routes        │  ← data-tour-step="summary"
│                                                               │
│ ┌──────────────┬────────────────────────────────────────────┐ │
│ │ [search    ] │  ▌ ✓  NEED-BASED FUNDING                   │ │
│ │              │     Queen's General Bursary      $4,000    │ │  ← row
│ │ Recommended  │     Evidence sentence…           82% · High│ │
│ │   for you 32 │     Requirements ⌄   Open eligibility →    │ │
│ │ All routes166│  ────────────────────────────────────────  │ │
│ │ Strong…    0 │  ▌ !  MERIT-BASED FUNDING                  │ │
│ │ Needs rev.95 │     Automatic Undergraduate Awards         │ │
│ │ Saved      0 │     …                                      │ │
│ │              │                                            │ │
│ │ Queen's      │  ───────────────────────────────────────── │ │
│ │ catalogue    │  Showing 1–8 of 166      Previous   Next   │ │
│ │ 155 awards…  │                                            │ │
│ └──────────────┴────────────────────────────────────────────┘ │
│  Disclaimer.                                                  │
└──────────────────────────────────────────────────────────────┘
```

- Page column: `max-width: 1180px`, centred, `padding: 28px clamp(16px, 4vw, 48px) 72px`.
- Body grid: `grid-template-columns: 232px minmax(0, 1fr)`, `gap: 40px`.
- Rail is `position: sticky; top: 24px; align-self: start`.
- Under 1000px the rail becomes a horizontal, scrollable strip above the ledger
  (search full width, filters in a wrapping pill row, provenance below).
- Under 620px a row stacks: mark + main, then the money/score column beneath the main
  block, left-aligned.
- Body measure for the evidence sentence stays under 75ch at every width.

## Row anatomy

`grid-template-columns: 22px minmax(0, 1fr) 176px` (`gap: 16px`), 24px vertical padding,
a 1px hairline between rows (not after the last one).

- **Gutter:** status glyph — `Check` (green) for a match, `TriangleAlert` (gold) for
  review, `CircleHelp` (muted) for not eligible. 16px, no fill, no chip.
- **Main:** category/section in mono 10px uppercase muted; title in Newsreader
  20px/600 (`-0.01em`); summary or the two requirement sentences in DM Sans 13.5px
  muted, clamped to 3 lines; the evidence reason beneath in 13px with the status hue
  as its text colour, no box around it.
- **Side:** award value in Newsreader 17px with `font-variant-numeric: tabular-nums`;
  under it the status word in 11px uppercase mono; under that the match score and
  confidence for catalogue awards; under that the deadline (saved tab only). Right
  aligned. The save toggle sits at the top of this column as a 28px ghost icon button.
- **Actions row:** text links — "Requirements" (expand toggle, chevron rotates),
  "Open eligibility check" (violet), "View official page" (with `ExternalLink`),
  "Add to calendar" (saved tab, when the deadline resolves).
- **Expanded panel:** indented to the main column, hairline above it, holding the
  requirement list / checklist / published details. It is a region of the row, not a
  nested card: no border, no radius, no fill beyond a faint tint.
- Hover tints the whole row and brightens the title; focus-visible draws the violet
  ring; `.rowGlow` keeps today's 4s highlight animation.

## Colour and type tokens

The module defines its own semantic names on `.page`, mapped to the existing
`--qc-*` variables so both themes keep working, with the handful of values that need
a genuinely different light-mode value overridden under `:root[data-theme="light"] .page`.
No new palette entry, no hard-coded hex outside these two blocks.

| Local token | Dark source | Notes |
| --- | --- | --- |
| `--led-ink` | `var(--qc-2)` | primary text |
| `--led-muted` | `var(--qc-15)` | secondary text |
| `--led-surface` | `var(--qc-78)` | the one glass panel |
| `--led-hairline` | `var(--qc-57)` | rules and dividers |
| `--led-violet` | `var(--qc-10)` | the only interactive accent |
| `--led-violet-soft` | `var(--qc-13)` | focus ring / active rail tint |
| `--led-gold` | `var(--qc-25)` | needs review |
| `--led-green` | `var(--qc-63)` | strong match |
| `--led-rose` | `var(--qc-30)` | error hint |
| `--led-hover` | `rgba(255,255,255,.045)` | light: `rgba(17,51,93,.05)` |
| `--led-tint` | `rgba(255,255,255,.028)` | light: `rgba(17,51,93,.03)` |

Type scale: display 48px (clamped from 32px) Newsreader 600 `-0.02em`; row title 20px
Newsreader 600; money 17px Newsreader 600 tabular; body 13.5px DM Sans; label 10px mono
700 uppercase `0.08em`. Radii come from `--radius-*`; nothing on a row exceeds
`--radius-sm` because rows are ruled, not boxed.

Browser surfaces get themed: `::selection`, the caret, the focus ring, and a thin
custom scrollbar on the rail's overflow strip.

## Class-name contract

Both implementation tasks are written against this list, so the stylesheet and the
markup can be built in parallel. CSS-module camelCase, imported as `styles`.

`page`, `topBar`, `backLink`, `mark`, `masthead`, `title`, `lede`, `tally`, `tallyNum`,
`tallySep`, `body`, `rail`, `railSearch`, `searchInput`, `filterList`, `filterItem`,
`filterItemActive`, `filterCount`, `railNote`, `railNoteTitle`, `tourTrigger`,
`notice`, `noticeText`, `noticeList`, `noticeDismiss`, `ledger`, `row`, `rowMatch`,
`rowReview`, `rowNotEligible`, `rowGlow`, `rowMark`, `rowMain`, `rowSection`,
`rowTitle`, `rowSummary`, `rowReason`, `rowSide`, `rowValue`, `rowStatus`, `rowScore`,
`rowDeadline`, `saveToggle`, `saveToggleOn`, `rowActions`, `actionLink`,
`actionPrimary`, `expandToggle`, `expandToggleOpen`, `expandPanel`, `checklist`,
`checklistItem`, `met`, `flagged`, `unknown`, `requirementList`, `fullText`,
`calendarButton`, `hint`, `hintError`, `pagination`, `pageInfo`, `pageButton`,
`empty`, `emptyTitle`, `unresolved`, `footer`, `editLink`, `disclaimer`, `rowEnter`.

## Motion

- `rowEnter`: `opacity 0 → 1`, `translateY(6px) → 0`, 260ms, `cubic-bezier(.16,1,.3,1)`,
  staggered by index × 22ms up to the 8th row, re-keyed on view/page change only. Search is
  deliberately excluded: re-keying per keystroke would remount all eight rows and replay the
  stagger on every character, and rows are keyed by award id inside the container so a search
  change reconciles correctly without it.
- Expand: `grid-template-rows: 0fr → 1fr` plus opacity, 200ms.
- Hover/focus transitions: 140ms on background and colour only.
- Everything above collapses to no transition and no transform inside
  `@media (prefers-reduced-motion: reduce)`.

## Accessibility

- Filters stay real `<button>`s with `aria-pressed`; the rail is a `<nav>` labelled
  "Filter scholarships".
- The expand toggle is a `<button>` with `aria-expanded` and `aria-controls`; the
  panel gets an id derived from the award id. (Replaces today's `<details>`, so the
  open state survives a re-render and can be animated.)
- Every icon-only control keeps an `aria-label`; every status glyph is
  `aria-hidden` with the status also present as text.
- Contrast: body and muted text ≥ 4.5:1 in both themes; the status hues are used for
  text only where they clear 4.5:1, otherwise as the glyph colour with neutral text.
- Focus-visible ring on every interactive element, never `outline: none` alone.

## Verification

1. `npm run build`, `npm run lint`, `git diff --check`.
2. `node scripts/check-catalogue-checklist.mts` and the other affected self-checks
   (no lib changes expected, so these are regression only).
3. `node /Users/henrique/.claude/skills/impeccable/scripts/detect.mjs --json app/scholarships/page.tsx app/scholarships/scholarships.module.css`.
4. Browser pass at 1440px and 390px, dark and light, walking the parity contract:
   every filter, search, pagination, expand, save-toggle signed-out hint, empty state,
   the `?view=saved` and `?highlight=` deep links, and the tour.

## Decisions taken without a round trip

The user delegated every design decision and the plan approval in the invoking
message ("resolve all of your questions, approve the plan you created, and execute
everything without asking me anything"), so the following were decided from the brief
and the existing system rather than asked:

- Refine within the committed visual world instead of replacing DESIGN.md, because
  the redesign is scoped to one surface of a shipped product whose other routes share
  the same tokens.
- `pageSize` stays 8. It is behaviour, not styling, and nothing in the brief asks for it.
- `app/globals.css` keeps its `scholarship-*` rules untouched; `/scholarship-check`
  still depends on several of them.
- The frontend is exercised with the Claude-in-Chrome browser tools against the local
  dev server, since no Vercel agent-browser tool is available in this session.
