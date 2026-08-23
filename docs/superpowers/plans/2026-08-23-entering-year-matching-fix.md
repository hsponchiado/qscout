# Entering/Beyond Year-Matching Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix `yearLooksRelevant` in `app/lib/catalogue-matching.ts` so it interprets "entering", "in", "beyond", and "after" year-phrases according to their actual meaning, instead of comparing every qualifier word against the student's current year the same way.

**Architecture:** Single-function rewrite plus two one-line call-site updates. `yearLooksRelevant` gains a third parameter (`studyStage`) and splits its matching logic into three branches by qualifier word. No new files, no schema changes.

**Tech Stack:** TypeScript, Next.js 15. No test framework — this repo's convention is hand-written assert-based scripts (`scripts/check-*.mts`, run via `node scripts/check-*.mts` — Node strips TypeScript natively, no `tsx`/`ts-node` needed).

## Global Constraints

- The `in` qualifier's matching behavior must not change (verified correct against 6 live catalogue examples in the design spec).
- `entering` + `first` must check `context.studyStage === "entering-undergrad"`, not `context.year` (there is no "year 0" to shift to).
- `entering` + `second`/`third`/`fourth`/`final`/`graduating` must shift to `yearNumber === n - 1`.
- `beyond`/`after` must become `yearNumber > n` (student has progressed past year `n`), replacing the current `yearNumber === n`.
- The regex itself (`/(entering|in|beyond|after)\s+(?:the\s+)?(first|second|third|fourth|final|graduating)\s+year/g`, no `/i` flag) is unchanged — only the interpretation of its captures. Both call sites already pass pre-lowercased text (`catalogueText(award)` lowercases before either call site runs), so no case-folding is needed on the captured groups.
- `programLooksRelevant` and the other `initiallyLooksEligible` conditions (graduate/undergraduate wording, residency) are out of scope and must not change.

---

### Task 1: Fix `yearLooksRelevant`'s qualifier-word handling

**Files:**
- Modify: `app/lib/catalogue-matching.ts:110-119` (the `yearLooksRelevant` function)
- Modify: `app/lib/catalogue-matching.ts:123` (the `initiallyLooksEligible` call site)
- Modify: `app/lib/catalogue-matching.ts:281` (the `resolveYear` call site)
- Modify: `scripts/check-catalogue-checklist.mts` (regression tests)

**Interfaces:**
- Consumes: `ScholarshipContext` (already has `year: string` and `studyStage: string`, both already present in every context this function receives — no type changes needed).
- Produces: `function yearLooksRelevant(text: string, year: string, studyStage?: string): boolean` (module-private, unchanged export surface — `initiallyLooksEligible` and `resolveYear` remain the only exported/tested entry points that exercise it).

- [ ] **Step 1: Write the failing regression tests**

Open `scripts/check-catalogue-checklist.mts`. First, add `initiallyLooksEligible` to the existing import from `../app/lib/catalogue-matching.ts`:

```ts
import {
  catalogueChecklist,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueConfidence,
  emptyContext,
  findQuickWins,
  initiallyLooksEligible,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "../app/lib/catalogue-matching.ts";
```

Then insert the following block immediately before the file's final `if (failures > 0) {` block (i.e. right after the existing `identityNoAnswerAward` check, which currently ends the file's test cases):

```ts
// Regression case (live catalogue, Mining Engineering Scholarship): "entering the
// fourth year" means the student is currently in year 3, about to start year 4 -
// not that their current year label is literally "fourth". A year-3 student must
// now look eligible; a year-4 student (already past the transition) must not.
const miningEngineeringAward = makeAward(
  "mining-engineering-scholarship",
  "Established in May 2007 by Bill James, LL.D 1990, and awarded on the basis of academic excellence and demonstrated leadership qualities to a student entering the fourth year of the Mining Engineering program in Smith Engineering. Students should apply by letter, with a resume, to the Robert M. Buchan Department of Mining Engineering by March 31."
);
check(
  "entering the fourth year: a year-3 student (about to enter year 4) now looks eligible",
  initiallyLooksEligible(miningEngineeringAward, { ...emptyContext, year: "3" })
);
check(
  "entering the fourth year: a year-4 student (already in year 4) no longer looks eligible",
  !initiallyLooksEligible(miningEngineeringAward, { ...emptyContext, year: "4" })
);

// Regression case (live catalogue, Ontario Professional Engineers Foundation for
// Education Scholarships): this award says "entering the first year" but is
// published on the general current-students catalogue page, so it never gets the
// audience: "entering-undergrad" tag some other admission-only sources get. There
// is no "year 0" to shift to for "entering first year" - it must check studyStage
// instead of year.
const ontarioEngineersAward = makeAward(
  "ontario-professional-engineers-foundation-for-education-scholarships",
  "Ontario Professional Engineers Foundation for Education Admission Scholarships: Established by the Ontario Professional Engineers Foundation for Education and last revised in November 2021. Awarded on the basis of academic excellence, demonstrated leadership ability, and participation in extra-curricular activities to students entering the first year of a Bachelor of Applied Science degree program in Smith Engineering that is accredited by the CEAB."
);
check(
  "entering the first year: an entering-undergrad student (year '1') looks eligible",
  initiallyLooksEligible(ontarioEngineersAward, { ...emptyContext, studyStage: "entering-undergrad", year: "1" })
);
check(
  "entering the first year: a current-undergrad year-1 student no longer looks eligible (fixes the false positive)",
  !initiallyLooksEligible(ontarioEngineersAward, { ...emptyContext, studyStage: "current-undergrad", year: "1" })
);

// Same award, tested through catalogueChecklist/resolveYear (the second call site)
// to prove studyStage is threaded through there too, not just initiallyLooksEligible.
const ontarioEngineersEnteringContext: ScholarshipContext = { ...baseContext, studyStage: "entering-undergrad", year: "1" };
const ontarioEngineersEnteringChecklist = catalogueChecklist(ontarioEngineersAward, ontarioEngineersEnteringContext);
check(
  "resolveYear via catalogueChecklist: entering-undergrad studyStage resolves the year signal to met",
  ontarioEngineersEnteringChecklist.find((item) => item.signal === "year")?.status === "met"
);
const ontarioEngineersCurrentContext: ScholarshipContext = { ...baseContext, studyStage: "current-undergrad", year: "1" };
const ontarioEngineersCurrentChecklist = catalogueChecklist(ontarioEngineersAward, ontarioEngineersCurrentContext);
check(
  "resolveYear via catalogueChecklist: current-undergrad year-1 student resolves the year signal to flagged, not met",
  ontarioEngineersCurrentChecklist.find((item) => item.signal === "year")?.status === "flagged"
);

// Regression case (live catalogue, Walter Thumm Memorial Scholarship in Physics):
// "beyond the second year" means the student has progressed past year 2 (year 3
// or 4), not that their current year label is literally "second". Years 3 and 4
// must now look eligible; year 2 (not yet past it) must not.
const walterThummAward = makeAward(
  "walter-thumm-memorial-scholarship-in-physics",
  "Established by his family and friends in memory of Walter Thumm, Professor at Queen's until his death in 1977. By his understanding and enjoyment of physics, by his writing, and by his own example, he inspired countless students and teachers of physics. Awarded on the recommendation of the Physics Department to a student beyond the second year who has indicated his/her intention of pursuing a career in teaching physics, preferably at the high school level, and who has a strong aptitude in physics as well as a demonstrated commitment to teaching. Applications should be made prior to 31 March to the Department of Physics, Engineering Physics and Astronomy."
);
check(
  "beyond the second year: a year-3 student now looks eligible",
  initiallyLooksEligible(walterThummAward, { ...emptyContext, year: "3" })
);
check(
  "beyond the second year: a year-4 student now looks eligible",
  initiallyLooksEligible(walterThummAward, { ...emptyContext, year: "4" })
);
check(
  "beyond the second year: a year-2 student no longer looks eligible (fixes the previous false positive)",
  !initiallyLooksEligible(walterThummAward, { ...emptyContext, year: "2" })
);

// Unchanged-behavior control (live catalogue, Mark Pettit Memorial Prize): "in the
// third year" must keep matching the student's literal current year - the "in"
// branch is not touched by this fix.
const markPettitAward = makeAward(
  "mark-pettit-memorial-prize",
  "Established in April 2002 by friends and family in memory of Mark Pettit, B.Sc. (Mechanical Engineering) 2000. Awarded annually to a student in the third year of the Mechanical Engineering program in Smith Engineering who has applied and been accepted into the Queen's Undergraduate Internship Program (QUIP). The candidate should demonstrate an enthusiasm for engineering and a proven record of helping his/her classmates, as well as a solid academic record. Nomination forms are available from the Department of Mechanical Engineering and must be submitted to the Department by 15 April. Selection of the candidate is made by the Head of the Department of Mechanical Engineering in consultation with faculty and students."
);
check(
  "in the third year: a year-3 student still looks eligible (unchanged)",
  initiallyLooksEligible(markPettitAward, { ...emptyContext, year: "3" })
);
check(
  "in the third year: a year-2 student still does not look eligible (unchanged)",
  !initiallyLooksEligible(markPettitAward, { ...emptyContext, year: "2" })
);
```

- [ ] **Step 2: Run the script and confirm the expected checks fail**

Run: `node scripts/check-catalogue-checklist.mts`

Expected: these checks print `FAIL` (the current, unfixed code produces the opposite result for each):
- `entering the fourth year: a year-3 student (about to enter year 4) now looks eligible`
- `entering the fourth year: a year-4 student (already in year 4) no longer looks eligible`
- `entering the first year: a current-undergrad year-1 student no longer looks eligible (fixes the false positive)`
- `resolveYear via catalogueChecklist: current-undergrad year-1 student resolves the year signal to flagged, not met`
- `beyond the second year: a year-3 student now looks eligible`
- `beyond the second year: a year-4 student now looks eligible`
- `beyond the second year: a year-2 student no longer looks eligible (fixes the previous false positive)`

Expected: these checks already print `PASS` (the current code coincidentally already gets these right, since "entering the first year" happens to require exact year-1 matching today, and "in"/control cases are already correct):
- `entering the first year: an entering-undergrad student (year '1') looks eligible`
- `resolveYear via catalogueChecklist: entering-undergrad studyStage resolves the year signal to met`
- `in the third year: a year-3 student still looks eligible (unchanged)`
- `in the third year: a year-2 student still does not look eligible (unchanged)`

- [ ] **Step 3: Implement the fix**

In `app/lib/catalogue-matching.ts`, find:

```ts
function yearLooksRelevant(text: string, year: string) {
  if (!year) return true;
  const normalizedYear = year.toLowerCase();
  const yearNumber = normalizedYear.match(/[1-4]/)?.[0];
  if (!yearNumber) return true;
  const explicitYears = [...text.matchAll(/(?:entering|in|beyond|after)\s+(?:the\s+)?(?:first|second|third|fourth|final|graduating)\s+year/g)].map((match) => match[0]);
  if (explicitYears.length === 0) return true;
  const names: Record<string, string[]> = { "1": ["first"], "2": ["second"], "3": ["third"], "4": ["fourth", "final", "graduating"] };
  return explicitYears.some((value) => names[yearNumber].some((name) => value.includes(name)));
}
```

Replace it with:

```ts
function yearLooksRelevant(text: string, year: string, studyStage?: string) {
  if (!year) return true;
  const yearNumber = Number(year.match(/[1-4]/)?.[0]);
  if (!yearNumber) return true;
  const matches = [...text.matchAll(/(entering|in|beyond|after)\s+(?:the\s+)?(first|second|third|fourth|final|graduating)\s+year/g)];
  if (matches.length === 0) return true;
  const ordinalNumber: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, final: 4, graduating: 4 };
  return matches.some(([, qualifier, ordinal]) => {
    const n = ordinalNumber[ordinal];
    if (qualifier === "entering") return n === 1 ? studyStage === "entering-undergrad" : yearNumber === n - 1;
    if (qualifier === "in") return yearNumber === n;
    return yearNumber > n; // "beyond" / "after": has progressed past year n
  });
}
```

Then find the `initiallyLooksEligible` call site:

```ts
  if (!programLooksRelevant(text, context.program) || !yearLooksRelevant(text, context.year)) return false;
```

Replace it with:

```ts
  if (!programLooksRelevant(text, context.program) || !yearLooksRelevant(text, context.year, context.studyStage)) return false;
```

Then find the `resolveYear` call site:

```ts
function resolveYear(context: ScholarshipContext, text: string): ChecklistItemStatus {
  if (!context.year) return "unknown";
  // Same defensive note as resolveProgram: initiallyLooksEligible already checked this.
  return yearLooksRelevant(text, context.year) ? "met" : "flagged";
}
```

Replace it with:

```ts
function resolveYear(context: ScholarshipContext, text: string): ChecklistItemStatus {
  if (!context.year) return "unknown";
  // Same defensive note as resolveProgram: initiallyLooksEligible already checked this.
  return yearLooksRelevant(text, context.year, context.studyStage) ? "met" : "flagged";
}
```

- [ ] **Step 4: Run the script and confirm everything passes**

Run: `node scripts/check-catalogue-checklist.mts`

Expected: `All checks passed.` with zero failures.

- [ ] **Step 5: Verify against the full live catalogue**

Start the dev server if it isn't already running (`npm run dev`, note the port it prints — 3000 or the next free port), then fetch the live catalogue and write a throwaway diagnostic script (do not commit it):

```bash
curl -s http://localhost:3000/api/scholarships -o /tmp/qscout-catalogue.json
```

(Replace `3000` with whatever port `npm run dev` actually printed.)

Create `/tmp/qscout-year-diagnostic.mts`:

```ts
import { readFileSync } from "node:fs";
import { initiallyLooksEligible, emptyContext, type CatalogueAward } from "/Users/henrique/Documents/GitHub/qscout/app/lib/catalogue-matching.ts";

const data = JSON.parse(readFileSync("/tmp/qscout-catalogue.json", "utf8"));
const awards: CatalogueAward[] = data.scholarships;

const explicitYearRe = /(entering|in|beyond|after)\s+(?:the\s+)?(first|second|third|fourth|final|graduating)\s+year/gi;
const interesting = awards.filter((a) => {
  const text = `${a.section} ${a.title} ${a.details}`.toLowerCase();
  return [...text.matchAll(explicitYearRe)].some(([, qualifier, ordinal]) => qualifier !== "in" || ordinal !== "first"); // surface everything except the most common, already-correct "in first year" shape
});

for (const award of interesting) {
  const text = `${award.section} ${award.title} ${award.details}`.toLowerCase();
  const matches = [...text.matchAll(explicitYearRe)].map((m) => `${m[1]} ${m[2]} year`);
  const resultsByYear = ["1", "2", "3", "4"].map((y) => `${y}:${initiallyLooksEligible(award, { ...emptyContext, year: y }) ? "Y" : "n"}`);
  const enteringResult = initiallyLooksEligible(award, { ...emptyContext, studyStage: "entering-undergrad", year: "1" });
  console.log(award.id, "|", matches.join(", "), "| years 1-4:", resultsByYear.join(" "), "| entering-undergrad:", enteringResult ? "Y" : "n");
}
```

Run: `node /tmp/qscout-year-diagnostic.mts`

Read every printed line and confirm each result matches the expected shape:
- An `entering N year` phrase (N = second/third/fourth/final/graduating) should show `Y` at exactly year `N-1` and `n` everywhere else.
- An `entering first year` phrase should show `entering-undergrad: Y`; whether years 1-4 show `Y` or `n` depends on whether that award also has an `audience: "entering-undergrad"` tag enforced elsewhere (not part of this function) — a `current-undergrad`-only `n` result across years 1-4 for an "entering first year" award is expected and correct.
- A `beyond N year` or `after N year` phrase should show `Y` at every year greater than `N` and `n` at year `N` and below.
- An `in N year` phrase (only reachable here if it co-occurs with a non-"in"/non-"first" match in the same award) should show `Y` only at year `N`.

If any award's result doesn't match this shape, stop and investigate that award's exact text before proceeding — it may reveal a phrasing pattern the fixtures in Step 1 didn't anticipate.

Delete the throwaway files when done: `rm /tmp/qscout-catalogue.json /tmp/qscout-year-diagnostic.mts`.

- [ ] **Step 6: Full verification**

Run:
```bash
npm run build
npm run lint
git diff --check
```

Expected: clean build, no new lint errors (the file's own pre-existing warnings, if any, are unaffected), no whitespace errors.

- [ ] **Step 7: Manual verification**

This fix only has an observable effect for a signed-in student whose profile has a `year` set — `/scholarships`'s anonymous/signed-out view uses `emptyContext`, whose `year` is `""`, so `yearLooksRelevant` short-circuits to `true` for everyone and never exercises this fix. There is no way to manually verify this in the current environment (no test account — see CLAUDE.md's auth notes). The regression tests (Step 1-4) and the live-catalogue diagnostic (Step 5) are this fix's actual verification. If a real account becomes available later: sign in, set year to "3" in Settings, and confirm "Mining Engineering Scholarship" and "Walter Thumm Memorial Scholarship in Physics" now appear among recommended/eligible awards on `/scholarships` (search by title) where they previously wouldn't have.

At minimum, confirm the dev server still serves `/scholarships` without errors after the change:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/scholarships
```

(Replace `3000` with whatever port `npm run dev` printed.) Expected: `200`.

- [ ] **Step 8: Commit**

```bash
git add app/lib/catalogue-matching.ts scripts/check-catalogue-checklist.mts
git commit -m "fix: interpret entering/beyond/after year-phrases by their actual meaning"
```
