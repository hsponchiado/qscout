# Home page redesign: today's action list

Date: 2026-09-18
Status: approved by the user in conversation

## Problem

For a signed-in student the home page shows almost no personal information. The only
things that vary per student are the greeting and one line of profile text
(`Computing · Year 2 · All funding routes selected`). Everything else is fixed:

- a "Your scholarship profile is ready" card whose body text is identical for everyone;
- a six-item "requirements most awards have in common" checklist that never changes,
  never reflects the student's own awards, and duplicates what `/eligibility` already
  does properly with quoted published evidence.

Meanwhile the interesting data already exists and is computed on other routes: 9 strong
matches, 30 awards needing review, 209 funding routes, 2 saved awards, 17 awards one or
two answers away from matching, parseable deadlines, and catalogue freshness.

The page is also short — it ends after the checklist — so it reads as a landing page
that happens to sit behind a login, rather than the place a student returns to.

## Direction

**Home answers one question: what should I do about scholarships today?**

It becomes a stacked list of action blocks, in priority order, where every row is a
specific next step linking into work that already exists. It stops explaining what
scholarships are (the catalogue and eligibility routes do that) and stops duplicating
`/scholarships`.

Structure:

```
Good afternoon, Henrique.
3 things worth your time today.
9 strong · 30 review · 2 saved · 209 routes

⏳ YOUR DEADLINES                             (2)
   F. W. Minkler Award               Oct 1 · 13 days
   Margaret Hooey Governance Award   Feb 1

◆ ONE ANSWER AWAY                            (17)
   Dance Club Award                  1 condition left
   Charles C. J. Lorimer Memorial    1 condition left
   Show 14 more →

✦ NEW SINCE YOUR LAST VISIT                   (3)
   Beatrice Bryce Memorial Bursary   now a strong match

▸ FINISH YOUR PROFILE                         (1)
   Residency unanswered              12 awards stuck in review

────────────────────────────────────────────────────
Computing · Year 2 · profile 90%   Catalogue updated 18 Sep
```

## Scope

**In scope:** `app/page.tsx` (the signed-in branch only) and a new
`app/page.module.css`. A new `seen_match_ids` column in `supabase/schema.sql` plus the
matching field in `app/lib/profile.ts`.

**Out of scope, must not change:** `app/globals.css`; the `Onboarding` and `AuthScreen`
branches of `app/page.tsx`; `/scholarships`, `/eligibility`, `/settings`; the matching
rules in `app/lib/catalogue-matching.ts`; `CardNav`; `ChatAssistant`.

## Two derived values named exactly

- **The subhead count.** "3 things worth your time today" counts the **non-empty action
  blocks**, not the rows inside them — a student with 17 quick wins has one thing to do,
  not seventeen. One block reads "1 thing worth your time today"; zero blocks replaces
  the line with "You're all caught up."
- **Profile completeness.** The percentage in the footer strip is the fraction of the six
  fields that feed matching signals — program, year, academic standing, financial need,
  residency, eligibility groups — that have a value. Eligibility groups counts as
  answered when the student has either selected at least one group or explicitly saved an
  empty selection, so a student who legitimately belongs to none is never stuck below
  100%.

## Blocks

Ordering is fixed: deadlines, one answer away, new since last visit, finish your profile.
**A block with no rows is not rendered at all** — no empty cards. When all four are
empty, the page shows a single "You're all caught up" line linking to `/scholarships`.

### ⏳ Your deadlines

Saved awards (`loadSavedAwards(userId)`) resolved against the static list and the live
catalogue, passed through `extractDeadline` then `resolveDeadlineDate`. Only awards whose
deadline text resolves to a real date appear. Sorted nearest first, at most 5 rows, with
a "Show all saved →" link to `/scholarships?view=saved` when there are more.

The label is **"Your deadlines"**, not "Closing soon". A saved award's next deadline is
often months away, so "closing soon" beside a February date would be untrue, and
restricting the block to a 60-day window would leave it empty nearly always. A countdown
(`· 13 days`) is appended only when the date is under 30 days out.

### ◆ One answer away

`findQuickWins(catalogue, context, catalogueAnswers)` already computes exactly this set:
awards currently in review with one or two unresolved checklist items. At most 5 rows,
each showing its unresolved count and linking to that award's eligibility check, with
"Show N more →" to `/scholarships?view=review`.

### ✦ New since your last visit

Awards that are strong matches now and were not at the end of the previous visit.

Requires new stored state, because match status is computed live from the catalogue,
profile and answers — it is not persisted anywhere, so a timestamp alone cannot answer
"what changed". The state is the set of award keys that were strong matches when the
student last loaded home:

- New column `seen_match_ids text[] not null default '{}'` on `profiles`, surfaced as
  `StudentProfile.seenMatchIds` and written by a `saveSeenMatches(userId, keys)` helper
  in `app/lib/profile.ts`. Keys are `"static:<id>"` / `"catalogue:<id>"`, the same shape
  `/scholarships` already uses for saved awards.
- On load, compute the current strong-match key set, diff it against the stored set,
  capture the difference **into React state before writing back**, then write the current
  set. Capturing first means a stray refresh does not eat the block mid-session, while
  the block still disappears on the next genuine visit — which is what "since your last
  visit" means.
- **First load after the migration** the stored array is empty, so every current match
  would read as new. When the stored array is empty the page seeds it silently and
  renders no block. The cost is that a genuinely brand-new account misses its first
  batch, which is the right trade against showing nine "new" awards to someone who has
  never been here.
- At most 5 rows, linking to each award on `/scholarships?highlight=…&highlightKind=…`.

This column needs the same manual Supabase SQL-editor migration as every other
`supabase/schema.sql` change in this repo. Until it is applied, `loadProfile` reads the
column back as `undefined`; the page must treat that as "seed silently" and render no
block, so a missing migration degrades to the block never appearing rather than to an
error or a false "new" list.

### ▸ Finish your profile

For each profile field that feeds a matching signal, the number of awards currently in
review whose checklist reports `unknown` for that signal. `catalogueChecklist` already
returns per-signal status, so each row is a real count.

Signal → profile field: `academic` → academic standing, `need` → financial need,
`residency` → residency, `identity` → eligibility groups, `program` → program,
`year` → year. The `impact` and `experience` signals are excluded — no profile field can
resolve either one, so they would always show as a gap the student cannot close.

Rows are sorted by how many awards each gap blocks, at most 3, each linking to
`/settings`. A field the student has answered never appears, so the block disappears as
the profile fills in.

## What is removed

- The "Your scholarship profile is ready" card. Its content collapses into the footer
  strip (`Computing · Year 2 · profile N%`) with an "Edit →" link to `/settings`.
- The static six-item requirements checklist and its `scholarshipRequirements` data, the
  "Important: automatic awards…" note, and the "All scholarship requirements and
  questions appear inside the QScout match workspace" line.

The greeting stays, including its GSAP entrance animation and the time-of-day logic.

## Parity contract

Behaviour that exists today and must still work:

1. The greeting: time-of-day wording, the student's name, and the GSAP entrance.
2. `CardNav`, `ChatAssistant` and `ThemeToggle` mount exactly as they do now.
3. The `grainient` canvas renders as it does now.
4. The onboarding branch (`!profile`) and the loading branch (`profile === undefined`)
   are untouched.
5. The product tour: `HOME_TOUR_STEPS` keeps five steps with exactly one
   `data-tour-step` element each, and `autoStart` / `seenOverride` / `onSeenChange`
   behave as they do now. **The `checklist` step must be retargeted** — its current
   target is being deleted. It becomes the "One answer away" block, with body copy
   describing that block instead of the prep checklist.
6. "View my scholarships" and "Update profile" remain reachable; they move into the
   tally line and the footer strip respectively. The `view-scholarships` tour target
   moves with the button.
7. `markTourSeen(user.id, "home")` still fires when the tour closes.

## Data loading

Home currently loads only the profile and the Supabase user. Three of the four blocks
need more:

- the live catalogue (`GET /api/scholarships`, the same server-cached 24h route
  `/scholarships` calls);
- saved awards (`loadSavedAwards(userId)`);
- the device-local answer stores `qscout-scholarship-specific-answers` and
  `qscout-scholarship-catalogue-answers`.

Each block renders as soon as its own data is ready rather than blocking the page; the
greeting and tally appear immediately. If the catalogue fetch fails, the three blocks
that depend on it are omitted and the page still renders — the same
offline-tolerant behaviour `/scholarships` already has.

This makes home meaningfully heavier than it is today: it evaluates ~200 awards
client-side, which is the same work `/scholarships` already does on every visit. That is
an accepted cost of the redesign, not an oversight.

## Styling

A new `app/page.module.css` in the same ledger idiom as
`app/scholarships/scholarships.module.css`: hairline-ruled rows rather than nested cards,
mono uppercase section labels, Newsreader for the headline and for numerals, DM Sans for
everything functional, local `--home-*` tokens mapped from the existing `--qc-*`
variables with a `:global(:root[data-theme="light"])` override block. No new colour, font
or dependency. `app/globals.css` is not edited; its `scholarship-guide`,
`scholarship-matcher`, `scholarship-grid` and `scholarship-requirement` rules become dead
but are left in place.

Motion: one authored moment — the blocks rise and fade in a short stagger on first load,
disabled under `prefers-reduced-motion`. The greeting keeps its existing GSAP animation.

Responsive: a single column throughout; the row's right-hand value wraps under the title
below 620px. No horizontal overflow at 390px.

## Verification

1. `npm run build`, `npm run lint`, `git diff --check`.
2. Browser pass at 1440px and 390px in both themes: every block renders with real data,
   every row links where it claims, empty blocks are absent rather than empty, and the
   all-empty state appears when nothing is actionable.
3. The tour: all five steps land on a real element, including the retargeted step.
4. The migration: apply `seen_match_ids` to the live project, confirm the first load
   seeds silently with no block, then make a profile change that creates a new strong
   match and confirm the block appears on the next visit and is gone on the one after.
5. Confirm the page still renders with the catalogue fetch failing (offline).
