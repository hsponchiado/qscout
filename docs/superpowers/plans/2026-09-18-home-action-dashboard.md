# Home Action Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the home page's static profile card and generic requirements checklist with four data-driven action blocks that tell a signed-in student what to do about scholarships today.

**Architecture:** All derivation logic lives in one new pure module, `app/lib/home-actions.ts`, so it can be unit-checked offline the way this repo's other matching logic is. `app/page.tsx` fetches the data those helpers need and renders their output; a new `app/page.module.css` styles it in the same ledger idiom `/scholarships` uses. One new `profiles` column stores which awards were strong matches at the end of the student's last visit.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, CSS Modules, lucide-react, Supabase, GSAP (existing greeting animation only).

## Global Constraints

- The full specification is `docs/superpowers/specs/2026-09-18-home-action-dashboard-design.md`. Read it before starting; its "Parity contract" (7 items) and "Blocks" sections are binding.
- Files in scope: `app/page.tsx`, `app/page.module.css` (new), `app/lib/home-actions.ts` (new), `scripts/check-home-actions.mts` (new), `app/lib/profile.ts`, `supabase/schema.sql`. Nothing else.
- Do NOT edit `app/globals.css`, `app/lib/catalogue-matching.ts`, `app/lib/scholarships-data.ts`, `app/lib/deadline.ts`, `app/lib/saved-scholarships.ts`, `app/components/*`, or any other route.
- No new dependency, no new font, no new palette entry. Every colour in the new stylesheet is a `var(--qc-*)` mapping or a documented local rgba token.
- Dark is `:root`; light overrides go in a `:global(:root[data-theme="light"]) .page` block — a CSS module hashes a bare `:root[data-theme="light"]` and it would silently never apply.
- `app/globals.css` contains bare element rules, including `header{display:flex;justify-content:space-between}`. Any `<header>` in the new markup must set its own `display`.
- All motion is disabled under `@media (prefers-reduced-motion: reduce)`.
- A block with no rows is not rendered at all. All four empty renders one "You're all caught up" line.
- Never invent a deadline, a count, or a match. Every number shown is derived from real data; when data is missing the row or block is omitted.
- Do NOT run `git push` at any point. The user reviews before anything reaches the remote.

---

## File Structure

| File | Responsibility |
| --- | --- |
| `app/lib/home-actions.ts` | **New.** Pure derivations: deadline rows, quick-win rows, the new-match diff, profile gaps, profile completeness, and the subhead count. No React, no fetch, no browser API. |
| `scripts/check-home-actions.mts` | **New.** Offline assert-based self-check for every helper above, in the style of `scripts/check-scholarship-sync.mts`. |
| `app/lib/profile.ts` | **Modified.** Adds `seenMatchIds` to `StudentProfile`, reads the new column in `loadProfile`, and adds `saveSeenMatches`. |
| `supabase/schema.sql` | **Modified.** Adds the `seen_match_ids` column. |
| `app/page.module.css` | **New.** Every style for the redesigned signed-in home page. |
| `app/page.tsx` | **Modified.** Signed-in branch only: data loading and JSX. |

**Tasks 1, 2 and 3 are independent and are dispatched in parallel** — they touch disjoint files. Task 4 consumes all three. Task 5 is the verification gate. No task runs `git push`.

---

### Task 1: Pure derivation helpers

**Files:**
- Create: `app/lib/home-actions.ts`
- Create: `scripts/check-home-actions.mts`

**Interfaces:**
- Consumes: types only — `CatalogueAward`, `ScholarshipContext`, `ChecklistItem` from `app/lib/catalogue-matching.ts`; `AnswerValue` from `app/lib/scholarships-data.ts`.
- Produces, for Task 4:

```ts
export type ActionRow = { key: string; title: string; detail: string; href: string };
export type ProfileGap = { field: string; label: string; blocked: number };

export function deadlineRows(saved: SavedAwardInput[], today: Date): ActionRow[];
export function quickWinRows(wins: QuickWinInput[]): ActionRow[];
export function newMatchRows(currentKeys: string[], seenKeys: string[] | undefined, titles: Record<string, string>): { rows: ActionRow[]; seedOnly: boolean };
export function profileGaps(checklists: ChecklistItem[][], profile: ProfileFieldsInput): ProfileGap[];
export function profileCompleteness(profile: ProfileFieldsInput): number;
export function subheadCount(blockRowCounts: number[]): number;
```

- [ ] **Step 1: Read the spec's "Blocks" section and the source functions you will mirror**

Read `docs/superpowers/specs/2026-09-18-home-action-dashboard-design.md` sections "Blocks" and "Two derived values named exactly". Then read, for their real signatures and return shapes:
- `app/lib/deadline.ts` — `extractDeadline`, `resolveDeadlineDate`, `deadlineSortKey`
- `app/lib/catalogue-matching.ts` — `findQuickWins`, `catalogueChecklist`, `ChecklistItem`, `ChecklistItemStatus`
- `scripts/check-scholarship-sync.mts` — the house style for a self-check script (a `check(name, condition)` helper, a failure counter, `process.exit(1)` on failure)

These helpers must be **pure**: they take already-fetched data and return rows. They must not call `fetch`, read `window`, or import anything from `app/components`.

- [ ] **Step 2: Write the failing self-check for `deadlineRows`**

```ts
// scripts/check-home-actions.mts
import { deadlineRows } from "../app/lib/home-actions.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { console.error(`FAIL: ${name}`); failures += 1; }
}

const today = new Date("2026-09-18T12:00:00Z");

// Only awards whose deadline text resolves to a real date appear, nearest first.
const rows = deadlineRows([
  { key: "catalogue:a", title: "Hooey Award", deadlineText: "1 February", href: "/x" },
  { key: "catalogue:b", title: "Minkler Award", deadlineText: "1 October", href: "/y" },
  { key: "catalogue:c", title: "Vague Award", deadlineText: "check the department", href: "/z" },
], today);
check("drops awards whose deadline does not resolve", rows.length === 2);
check("sorts nearest first", rows[0].title === "Minkler Award");

// A countdown is appended only under 30 days.
check("near deadline gets a countdown", /\d+ days/.test(rows[0].detail));
check("far deadline gets no countdown", !/\d+ days/.test(rows[1].detail));

// At most five rows.
const many = deadlineRows(Array.from({ length: 9 }, (_, i) => ({
  key: `catalogue:${i}`, title: `Award ${i}`, deadlineText: "1 October", href: "/a",
})), today);
check("caps at five rows", many.length === 5);
```

- [ ] **Step 3: Run it to verify it fails**

Run: `node scripts/check-home-actions.mts`
Expected: fails with a module-not-found error for `../app/lib/home-actions.ts`.

- [ ] **Step 4: Implement `deadlineRows`**

Reuse `resolveDeadlineDate` from `app/lib/deadline.ts` — do not write a second date parser. Sort by the resolved date ascending. Append `` ` · ${n} days` `` to the detail only when the resolved date is fewer than 30 days after `today`. Cap the result at 5.

- [ ] **Step 5: Run it to verify it passes**

Run: `node scripts/check-home-actions.mts`
Expected: all four deadline checks PASS.

- [ ] **Step 6: Add the remaining helpers, each with its checks first**

Write the check, watch it fail, implement, watch it pass, for each of:

- **`quickWinRows`** — maps already-computed quick wins to rows. Detail reads `"1 condition left"` / `"N conditions left"`. Caps at 5.
- **`newMatchRows`** — `seenKeys` `undefined` or empty returns `{ rows: [], seedOnly: true }` (the silent seed; assert this explicitly, it is the migration's safety behaviour). Otherwise returns the keys present in `currentKeys` but absent from `seenKeys`, capped at 5, with `seedOnly: false`. A key with no entry in `titles` is skipped rather than rendered with a blank title.
- **`profileGaps`** — counts, per signal, the checklists reporting `unknown` for it; maps signal → profile field using exactly `academic`, `need`, `residency`, `identity`, `program`, `year`; **asserts `impact` and `experience` never produce a gap**; omits any field the profile has answered; sorts by blocked count descending; caps at 3.
- **`profileCompleteness`** — fraction of the six matching-signal fields answered, returned as a rounded percentage. Assert that an explicitly-saved empty `eligibilityGroups` array counts as answered while `undefined` does not.
- **`subheadCount`** — counts non-empty blocks, not rows: `subheadCount([5, 0, 17, 0]) === 2`.

- [ ] **Step 7: Run the whole self-check**

Run: `node scripts/check-home-actions.mts`
Expected: every check PASS and `All checks passed.`

If plain `node` cannot resolve the import chain, switch the script to `npx tsx` and say so in your report — several sibling scripts in `scripts/` already need `tsx` for exactly that reason.

- [ ] **Step 8: Typecheck**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors.

---

### Task 2: Persist which awards were already seen as matches

**Files:**
- Modify: `app/lib/profile.ts`
- Modify: `supabase/schema.sql`

**Interfaces:**
- Produces, for Task 4: `StudentProfile.seenMatchIds?: string[]` and
  `export async function saveSeenMatches(userId: string, keys: string[]): Promise<void>`.

- [ ] **Step 1: Read how the tour-seen columns were added**

Read `app/lib/profile.ts` in full, and in `CLAUDE.md` the "Profile and persistence" section plus the paragraph about `tour_seen_home` / `tour_seen_scholarships`. This column follows the same pattern: a new column, read in `loadProfile`, written by a small dedicated updater, applied to the live project by hand.

Note the legacy-schema fallback in `saveProfile`: when Supabase reports a missing column it retries with a legacy-only payload, checking **both** Postgres's `42703` and PostgREST's `PGRST204`. Do not break that path.

- [ ] **Step 2: Add the column to the schema**

In `supabase/schema.sql`, alongside the existing `tour_seen_*` columns:

```sql
alter table public.profiles add column if not exists seen_match_ids text[] not null default '{}';
```

- [ ] **Step 3: Add the field to the type and read it in `loadProfile`**

```ts
seenMatchIds?: string[];
```

In `loadProfile`, map the row: `seenMatchIds: (row.seen_match_ids as string[] | null) ?? undefined`.

It must read back as `undefined` — not `[]` — when the column does not exist, because Task 4 treats `undefined` as "migration not applied, seed silently". Confirm the shape Supabase returns for a missing column before relying on it.

- [ ] **Step 4: Add `saveSeenMatches`**

Mirror `markTourSeen` exactly — same guard, same error handling, no throw:

```ts
export async function saveSeenMatches(userId: string, keys: string[]): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("profiles").update({ seen_match_ids: keys }).eq("id", userId);
  if (error) console.error("Failed to persist seen scholarship matches", error);
}
```

- [ ] **Step 5: Do not add this column to `saveProfile`'s payload**

`saveProfile` runs from Settings and Onboarding and would overwrite the seen set with whatever the form holds. `saveSeenMatches` is the only writer. Confirm by grep that `seen_match_ids` appears in exactly two places in `app/lib/profile.ts`: the `loadProfile` mapping and `saveSeenMatches`.

- [ ] **Step 6: Typecheck and run the schema self-check**

Run: `npx tsc --noEmit -p tsconfig.json` and `node scripts/check-schema-rls-coverage.mts`
Expected: no type errors; the RLS check still passes (the column is on an already-covered table, so it must not change that result).

---

### Task 3: The home stylesheet

**Files:**
- Create: `app/page.module.css`

**Interfaces:**
- Consumes: nothing.
- Produces, for Task 4, these class names exactly (CSS-module camelCase, imported as `styles`):

```
page shell greeting greetingWord greetingName greetingStar subhead
tally tallyNum tallySep tallyLink
block blockHead blockIcon blockLabel blockCount blockMore
row rowTitle rowDetail
gaps allClear footer footerProfile footerMeta editLink
blockEnter
```

- [ ] **Step 1: Read the two stylesheets this one must sit beside**

Read `app/scholarships/scholarships.module.css` (the ledger idiom this follows: local `--*` tokens on `.page`, a `:global(:root[data-theme="light"]) .page` override block, hairline-ruled rows, mono uppercase labels, Newsreader for headline and numerals) and `app/settings/settings.module.css` (the grainient-canvas page that does not set its own background). Match their conventions rather than inventing new ones.

Also read `DESIGN.md` for the type scale and the Two-Palette Rule: Ledger Violet is the only interactive accent; the Queen's tricolour is identity only and must not colour a control.

- [ ] **Step 2: Token block**

```css
.page {
  --home-ink: var(--qc-2);
  --home-muted: var(--qc-89);
  --home-surface: var(--qc-107);
  --home-hairline: var(--qc-57);
  --home-violet: var(--qc-10);
  --home-violet-soft: var(--qc-116);
  --home-shadow: var(--qc-109);
  --home-hover: rgba(255, 255, 255, .045);
}

:global(:root[data-theme="light"]) .page { --home-hover: rgba(17, 51, 93, .05) }
```

`.page` sets no `background` — the grainient wash behind it must show through, exactly as `app/settings/settings.module.css` does. Do not add `isolation: isolate`; it would trap the `z-index: -2` wash.

- [ ] **Step 3: Greeting, subhead and tally**

- `.shell`: `max-width: 1100px; margin: 0 auto; padding: 24px clamp(16px, 4vw, 48px) 80px`.
- `.greeting`: Newsreader, `clamp(30px, 4.6vw, 46px)`, weight 600, `-.02em`, `line-height: 1.05`, margin 0. `.greetingWord`, `.greetingName` and `.greetingStar` are the GSAP animation targets that already exist in `app/page.tsx` — keep them as separate inline spans and do not set a `transform` on them in CSS, or the animation will fight it.
- `.subhead`: DM Sans 15px, `--home-muted`, `margin: 12px 0 0`, `max-width: 62ch`.
- `.tally`: flex, wrap, baseline-aligned, 6px gap, DM Sans 13.5px `--home-muted`, `margin-top: 16px`. `.tallyNum` is Newsreader 22px/600 `--home-ink` with `font-variant-numeric: tabular-nums`. `.tallySep` is `--home-hairline`. `.tallyLink` is an unstyled-looking link that underlines on hover with `text-underline-offset: 3px`.

- [ ] **Step 4: Blocks and rows**

- `.block`: `margin-top: 34px`. No card — a block is a labelled region separated by its own rule, matching the ledger idiom. `border-top: 1px solid var(--home-hairline); padding-top: 18px`.
- `.blockHead`: flex, baseline, 10px gap. `.blockIcon` sizes the lucide glyph and is `--home-muted`. `.blockLabel`: mono 10px uppercase `.1em` `--home-ink`. `.blockCount`: mono 11px tabular `--home-muted`, `margin-left: auto`. `.blockMore`: DM Sans 13px `--home-violet`, its own row beneath the last row.
- `.row`: `display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 16px; align-items: baseline; padding: 13px 4px; border-bottom: 1px solid var(--home-hairline); text-decoration: none; color: inherit;` — rows are links. `.row:last-of-type { border-bottom: 0 }`. Hover tints with `--home-hover` and brightens the title; `:focus-visible` draws a 2px `--home-violet` ring.
- `.rowTitle`: Newsreader 17px/600 `--home-ink`. `.rowDetail`: DM Sans 12.5px `--home-muted`, tabular numerals, right-aligned.
- `.gaps` reuses `.row` for its items but its `.rowDetail` reads "N awards stuck in review".
- `.allClear`: centred, `padding: 48px 0`, DM Sans 14px `--home-muted`, with a violet link.

- [ ] **Step 5: Footer strip**

`.footer`: `display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-top: 40px; padding-top: 18px; border-top: 1px solid var(--home-hairline)`. `.footerProfile` and `.footerMeta` are DM Sans 12.5px `--home-muted`; `.editLink` is violet.

- [ ] **Step 6: Motion**

```css
.block { animation: blockEnter .3s cubic-bezier(.16, 1, .3, 1) backwards }
.block:nth-of-type(2) { animation-delay: 60ms }
.block:nth-of-type(3) { animation-delay: 120ms }
.block:nth-of-type(4) { animation-delay: 180ms }

@keyframes blockEnter { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }
```

- [ ] **Step 7: Responsive and reduced motion**

At `max-width: 620px` the `.row` becomes one column with `.rowDetail` wrapping underneath, left-aligned, and `.shell` padding tightens. Inside `@media (prefers-reduced-motion: reduce)`, `.block` and `.row` get `animation: none !important; transition: none !important`.

Verify at 390px that nothing overflows horizontally.

---

### Task 4: The page

**Files:**
- Modify: `app/page.tsx`

**Interfaces:**
- Consumes: every export from Task 1, `saveSeenMatches` and `StudentProfile.seenMatchIds` from Task 2, and every class from Task 3 via `import styles from "./page.module.css";`.
- Produces: the finished page. No exported API change.

- [ ] **Step 1: Read the file and the parity contract**

Read `app/page.tsx` in full, then the spec's "Parity contract" (7 items) and "What is removed". The loading branch (`profile === undefined`), the onboarding branch (`!profile`) and the auth branch are untouched — only the signed-in `return` changes, plus the data-loading effects and the tour step copy.

- [ ] **Step 2: Load the data the blocks need**

Home currently loads only the profile and the Supabase user. Add, in effects that do not block first paint:

- `fetch("/api/scholarships")` for the live catalogue, exactly as `app/scholarships/page.tsx` does, with the same `.catch` that degrades to an offline state rather than throwing;
- `loadSavedAwards(userId)`;
- the two device-local answer stores, read with `readJson` from `app/lib/profile.ts`: `qscout-scholarship-specific-answers` and `qscout-scholarship-catalogue-answers`.

The greeting, subhead and tally render immediately from the profile; each block renders when its own data arrives. If the catalogue fetch fails, the three blocks that need it are simply absent.

- [ ] **Step 3: Build the block inputs and call the helpers**

Derive, with `useMemo`, the same way `app/scholarships/page.tsx` does: the student's `ScholarshipContext` from the profile, each catalogue award's `catalogueEvaluation` status, and `catalogueChecklist` for the review-status awards. Feed those into `deadlineRows`, `quickWinRows` (over `findQuickWins`), `newMatchRows` and `profileGaps`.

Strong-match keys use the `"static:<id>"` / `"catalogue:<id>"` shape.

- [ ] **Step 4: Wire the seen-matches write**

```tsx
// Capture the diff into state BEFORE persisting the new set: a stray refresh must not eat
// the block mid-session, but it should be gone on the next genuine visit.
useEffect(() => {
  if (!user || !catalogueReady) return;
  const { rows, seedOnly } = newMatchRows(currentMatchKeys, profile.seenMatchIds, matchTitles);
  setNewMatches(seedOnly ? [] : rows);
  void saveSeenMatches(user.id, currentMatchKeys);
}, [user, catalogueReady, currentMatchKeys, profile.seenMatchIds, matchTitles]);
```

Run this exactly once per load — guard it so a later re-render with the same inputs does not re-diff against a set it has already overwritten.

- [ ] **Step 5: Retarget the tour's deleted step**

The `checklist` step's target is being removed. Replace that entry:

```tsx
{ target: "quick-wins", title: "Close the gap", body: "These awards are one or two answers away from matching. Answer what's missing and they move into your strong matches." },
```

and put `data-tour-step="quick-wins"` on the "One answer away" block. Keep `view-scholarships` on whichever control now leads to `/scholarships`. Confirm all five targets resolve to exactly one element each.

- [ ] **Step 6: Render**

Greeting (keeping the three GSAP spans and their refs untouched), subhead using `subheadCount`, tally, then the blocks in order — deadlines, one answer away, new since last visit, finish your profile — each omitted entirely when it has no rows, then the footer strip. When all four are empty, render `.allClear` instead.

Delete `scholarshipRequirements` and every element listed under "What is removed" in the spec.

- [ ] **Step 7: Typecheck**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors.

---

### Task 5: Verify

**Files:**
- Modify only if a check fails: any file from Tasks 1-4.

- [ ] **Step 1: Build, lint, self-checks**

```bash
npm run build && npm run lint && git diff --check
node scripts/check-home-actions.mts
node scripts/check-schema-rls-coverage.mts
```
Expected: build succeeds; lint reports 0 errors (7 warnings in other files are the pre-existing baseline); `git diff --check` silent; both scripts pass.

The dev server runs on port 3000 from this checkout and `npm run build` wipes `.next`. After the last build run `pkill -f "next dev"; rm -rf .next; (nohup npm run dev > /tmp/qscout-dev.log 2>&1 &)`, wait for `grep -q "Ready in" /tmp/qscout-dev.log`, and confirm port 3000 with `lsof -nP -iTCP:3000 -sTCP:LISTEN`.

- [ ] **Step 2: Apply the migration**

Report to the controller that `supabase/schema.sql`'s new `alter table` statement must be run by hand in the live Supabase SQL editor. Until it is, `seen_match_ids` reads back `undefined` and the "new since last visit" block must simply never appear — verify that is what happens rather than an error.

- [ ] **Step 3: Browser pass**

At 1440px and 390px, in both themes: every block renders with real data; every row navigates where it claims; empty blocks are absent rather than empty; the footer strip shows the real program, year and completeness; the greeting animation still runs; the tour's five steps all land on a real element.

- [ ] **Step 4: Fix everything found, in one batch, then confirm once**

One fix batch, one confirmation round, then stop.

---

## Self-Review

**Spec coverage:** Problem/Direction → Tasks 3-4. Blocks (4) → Task 1 helpers + Task 4 render. "Two derived values named exactly" → Task 1 Step 6. New stored state → Task 2 + Task 4 Step 4. What is removed → Task 4 Step 6. Parity contract (7) → Task 4 Steps 1, 5, 6 and Task 5 Step 3. Data loading → Task 4 Step 2. Styling → Task 3. Verification → Task 5.

**Placeholders:** none; every step names exact files, selectors, or code.

**Type consistency:** `ActionRow`/`ProfileGap` are defined in Task 1 and consumed in Task 4. `saveSeenMatches(userId, keys)` and `seenMatchIds?: string[]` are defined in Task 2 and consumed in Task 4 Step 4. Class names in Task 3 match the contract Task 4 imports. Match keys are `"static:<id>"`/`"catalogue:<id>"` in both Task 1 and Task 4.
