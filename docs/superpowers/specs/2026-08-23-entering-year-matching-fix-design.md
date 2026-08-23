# Fix `yearLooksRelevant`'s qualifier-word handling

## Problem

`yearLooksRelevant` in `app/lib/catalogue-matching.ts` decides whether an award's published "year" language matches a student's current year. It detects phrases like *"entering third year"*, *"in fourth year"*, or *"beyond the second year"* via one regex, then checks whether the phrase's ordinal word appears for the student's own year number — the same comparison for every qualifier word ("entering", "in", "beyond", "after"), regardless of what that word actually means.

This is documented as a known bug in `CLAUDE.md`: *"entering third year"* describes a student currently in year 2 (about to start year 3), but the code matches it against the student's *current* year label directly — hard-filtering out the genuinely eligible year-2 applicant and showing it to the year-3 applicant who already missed the transition. CLAUDE.md estimates about 15 live awards use "entering second/third/fourth year" phrasing for this kind of continuing-student transition, separate from the ~46 "entering first year" admission/entrance awards (new students, already handled via `award.audience === "entering-undergrad"` and `context.studyStage`).

Investigating the live catalogue (155 awards, fetched via `/api/scholarships`) before designing the fix surfaced two things CLAUDE.md's note didn't cover:

1. **"Beyond"/"after" have the same class of bug, inverted.** CLAUDE.md's note characterizes these as "implies currently at that year, no shift" — but the one live award using this phrasing, the Walter Thumm Memorial Scholarship in Physics, reads: *"awarded... to a student beyond the second year who has indicated his/her intention of pursuing a career in teaching physics..."* — meaning the student has progressed *past* year 2 (year 3 or 4), not that they're literally in year 2. Under the current code, only a year-2 student can match (backwards): the actually-eligible year-3/4 students are excluded, and the not-yet-eligible year-2 student is wrongly included. ("After" has zero live examples to verify against; it's treated identically to "beyond" on the reasonable assumption they share the same "progressed past N" meaning, since a generic dispatch cost nothing extra to also cover it correctly.)
2. **One live award uses "entering first year" without the `audience: "entering-undergrad"` tag.** The "Ontario Professional Engineers Foundation for Education Scholarships" award (*"...to students entering the first year of a Bachelor of Applied Science degree program..."*) is published on the general current-students catalogue page, not one of the two dedicated entering-undergrad-only source pages, so `award.audience` is never set for it. Under current code it matches any student whose `year` is `"1"` — but "entering first year" describes a brand-new student (a study-stage concept), not "currently partway through year 1" (there's no "year 0" for a continuing student to shift to). This one award falls through the cracks of the existing audience-tag mechanism.

## Scope

**In scope:**
- Rewrite `yearLooksRelevant` to interpret each of the four qualifier words ("entering", "in", "beyond", "after") according to its actual meaning, per the Design section below.
- Thread `context.studyStage` into `yearLooksRelevant` (a new second call argument) so "entering first year" phrasing can be evaluated against study stage instead of year number.
- Update both call sites (`initiallyLooksEligible`, `resolveYear`) to pass `context.studyStage` through.
- Regression tests in `scripts/check-catalogue-checklist.mts` built from real, already-read catalogue text (Mining Engineering Scholarship, Ontario Professional Engineers Foundation, Walter Thumm Memorial Scholarship, and at least one "in [ordinal] year" award as an unchanged-behavior control).
- A live-catalogue diagnostic (old logic vs. new logic, across a small student matrix) run during implementation to catch any regression the hand-picked fixtures don't cover — not committed, matching this repo's established verification convention.

**Out of scope:**
- The regex itself (`/(entering|in|beyond|after)\s+(?:the\s+)?(first|second|third|fourth|final|graduating)\s+year/gi`) is not changed — only the interpretation of what it captures.
- `programLooksRelevant` and the other `initiallyLooksEligible` conditions (graduate/undergraduate wording, residency) are untouched.
- The `signalRules` "year" `SignalRule` (used by `catalogueQuestions`/`catalogueChecklist` to decide whether to *ask* a year question at all, tested by `check-catalogue-question-relevance.mts`) is a separate mechanism from `yearLooksRelevant` (which decides whether an award is shown at all via `initiallyLooksEligible`) and is not part of this fix.
- Extending "year" beyond the existing 1–4 domain (Onboarding's year select is capped at "Fourth year+" = `"4"`) — the fix works within that existing domain.

## Design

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

Both call sites already pass already-lowercased text (`catalogueText(award)` lowercases before either reaches this function), matching the existing (unchanged) regex's lack of an `/i` flag — no new case-handling needed on the captured groups.

- **`entering` + first**: matches only when `studyStage === "entering-undergrad"` — the same rule the existing `award.audience === "entering-undergrad"` check already applies at the award level, now also reachable for untagged awards whose text happens to say "entering first year".
- **`entering` + second/third/fourth/final/graduating**: shifts to `yearNumber === n - 1` (the CLAUDE.md-documented fix — "entering third year" needs a student whose current year is 2).
- **`in`**: unchanged, exact match — verified correct against all 6 live "in [ordinal] year" examples in the current catalogue.
- **`beyond` / `after`**: `yearNumber > n` — the student has progressed past year `n`. Naturally capped by the existing 1–4 domain (a "beyond third year" award would only match year "4", since there's no "5").

Both call sites gain `context.studyStage` as the new third argument:
- `initiallyLooksEligible` (`app/lib/catalogue-matching.ts:123`): `yearLooksRelevant(text, context.year, context.studyStage)`.
- `resolveYear` (`app/lib/catalogue-matching.ts:281`): `yearLooksRelevant(text, context.year, context.studyStage)`.

Both functions already receive the full `context` object, so this is a one-line change at each call site — no new parameters threaded through intermediate functions.

## Edge cases

- **A tagged entering-undergrad award that also contains "entering first year" text**: already excluded upstream by `award.audience === "entering-undergrad" && context.studyStage !== "entering-undergrad"` in `initiallyLooksEligible`, before `yearLooksRelevant` is reached for that award's eligibility gate. The new studyStage check inside `yearLooksRelevant` reaches the same conclusion redundantly for these ~45 awards — harmless, not a behavior change for them.
- **`context.studyStage` unset** (e.g. `emptyContext`'s `studyStage: "current-undergrad"` default, before a real profile loads): `studyStage === "entering-undergrad"` evaluates `false`, so "entering first year" awards correctly stay unmatched rather than defaulting to a false positive — consistent with the product principle that uncertainty should never silently become a positive match.
- **A student in year "4" ("Fourth year+")** and an award requiring "beyond the third year": `yearNumber (4) > n (3)` → `true`. A student in year "3" does not match (not yet beyond year 3). No award in the current catalogue uses this specific phrasing, but the logic generalizes correctly.
- **Multiple qualifier phrases in one award's text**: `matches.some(...)` already handles this — if any detected phrase is satisfied, the award looks year-relevant, unchanged from current behavior.

## Testing / verification

Extend `scripts/check-catalogue-checklist.mts` (the file that already exercises `resolveYear` via `catalogueChecklist`, and therefore `yearLooksRelevant`) with cases built from real catalogue text:

- **Entering-shift regression** (Mining Engineering Scholarship, *"entering the fourth year"*): a year-3 context resolves the year signal as met/relevant; a year-4 context does not.
- **Entering-first-year studyStage regression** (Ontario Professional Engineers Foundation, *"entering the first year"*): an `entering-undergrad` studyStage context resolves as relevant regardless of `year`; a `current-undergrad` year-"1" context does *not* (proving the old, coincidentally-passing behavior no longer holds).
- **Beyond-shift regression** (Walter Thumm Memorial Scholarship, *"beyond the second year"*): year-3 and year-4 contexts resolve as relevant; a year-2 context does not.
- **Unchanged-behavior control** (any "in [ordinal] year" award already in the catalogue, e.g. the Rector Norman McLeod Rogers Scholarship's *"in fourth year"*): year-4 context still resolves as relevant, year-2 does not — proving the `in` branch wasn't disturbed.

During implementation, also run a throwaway (not committed) live-catalogue diff comparing old-logic vs. new-logic results for `initiallyLooksEligible` across a small matrix of sample students (years 1–4, both `current-undergrad` and `entering-undergrad` study stages) against all 155 live awards, to catch any regression the hand-picked fixtures above don't cover — the same technique that caught 5 real regressions during the year/academic regex fix earlier this session.

Standard verification also applies: `npm run build`, `npm run lint`, `git diff --check`, and manually confirming a "Needs review" award's year checklist item resolves correctly for a couple of real student profiles at `/scholarships`.
