# Catalogue Question-Relevance Regex Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop the `year` and `academic` catalogue eligibility questions from firing on sentences that don't actually support them (e.g. "each year" as a recurring deadline, or "Academic" as part of an unrelated program name), while still catching genuine year-of-study and academic-standing phrasing.

**Architecture:** Replace the one loose, bare-word alternative in each of the `year` and `academic` `signalRules` entries (`app/lib/catalogue-matching.ts`) with a phrase-anchored positive pattern that requires the trigger word to actually appear next to a standing/ordinal-specific word — no new fields, no new mechanism, same `SignalRule`/`exclude` shape already used elsewhere in the file.

**Tech Stack:** TypeScript, regex, this repo's existing `scripts/check-*.mts` assert-based testing convention (no framework).

## Global Constraints

- Only the `year` and `academic` `signalRules` entries change. The other 5 (`program`, `impact`, `need`, `residency`, `experience`) are confirmed reliable by a full-catalogue scan and are not touched.
- No new signal-matching mechanism, field, or file. The fix works entirely within the existing `keyword`/`exclude` regex shape on `SignalRule`.
- Follow this repo's existing testing convention: extend the existing `scripts/check-catalogue-question-relevance.mts`, don't create a new check script.
- A regex tightening can lose legitimate matches as easily as it removes false ones — this must be checked against the full live catalogue's actual text before being considered done, not just the two originally-reported cases.
- Verification before commit: `npm run build` and `npx eslint app scripts` must both pass clean (0 errors; pre-existing warnings in files this plan doesn't touch are fine).

Spec: `docs/superpowers/specs/2026-08-20-question-relevance-regexes-design.md`

---

### Task 1: Tighten the `year` and `academic` regexes, with regression coverage

**Files:**
- Modify: `app/lib/catalogue-matching.ts`
- Modify: `scripts/check-catalogue-question-relevance.mts`

**Interfaces:**
- Consumes: nothing new — this is a same-file regex edit to the existing `signalRules` array and its existing exported consumer `catalogueQuestions`.
- Produces: nothing new — `signalRules`, `catalogueQuestions`, `catalogueChecklist` (which reuses the same `signalRules` array for the match-score checklist) all keep their existing exported names and signatures. Downstream consumers (the Saved-tab checklist, the eligibility page) are unaffected by anything except which sentences now match.

- [ ] **Step 1: Tighten the `year` keyword**

In `app/lib/catalogue-matching.ts`, find:

```ts
  {
    signal: "year",
    label: "Does your current year or study stage match the award description?",
    keyword: /entering|\byear\b|upper year|final year|\bgraduat|beyond the second|second, third|third or fourth/i,
    exclude: /\bany year\b/i,
  },
```

Replace with:

```ts
  {
    signal: "year",
    label: "Does your current year or study stage match the award description?",
    keyword: /entering|\b(?:first|second|third|fourth|fifth|final|upper|senior|graduating|current)\s+year\b|\bgraduat|beyond the second|second, third|third or fourth/i,
    exclude: /\bany year\b/i,
  },
```

The bare `\byear\b`, `upper year`, and `final year` alternatives collapse into one ordinal/standing-anchored pattern — "year" only counts as a signal when it's directly preceded by one of those specific words. Every other alternative (`entering`, `\bgraduat`, `beyond the second`, `second, third`, `third or fourth`) and the `exclude` are unchanged.

- [ ] **Step 2: Tighten the `academic` keyword**

Find:

```ts
  {
    signal: "academic",
    label: "Do you meet the academic standing, GPA, or average described?",
    keyword: /academic|gpa|average|\bstanding\b|grades|merit/i,
  },
```

Replace with:

```ts
  {
    signal: "academic",
    label: "Do you meet the academic standing, GPA, or average described?",
    keyword: /academic\s+(?:standing|performance|achievement|status|record|excellence)|gpa|average|\bstanding\b|grades|merit/i,
  },
```

Only the bare `academic` alternative changes — "academic" only counts on its own when directly followed by one of those standing-related words. `gpa`, `average`, `\bstanding\b`, `grades`, and `merit` are unchanged and still match on their own, exactly as before.

- [ ] **Step 3: Add regression cases to `scripts/check-catalogue-question-relevance.mts`**

Find the end of the file:

```ts
// A genuine "graduating student" condition must still generate the year
// question — the word-boundary fix must not suppress real conjugations of
// "graduate".
const graduatingAward = makeAward("This scholarship is awarded to a graduating student in the Faculty of Arts and Science.");
const graduatingQuestions = catalogueQuestions(graduatingAward);
check("Graduating student: year question generated", graduatingQuestions.some((q) => q.signal === "year"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

Replace with:

```ts
// A genuine "graduating student" condition must still generate the year
// question — the word-boundary fix must not suppress real conjugations of
// "graduate".
const graduatingAward = makeAward("This scholarship is awarded to a graduating student in the Faculty of Arts and Science.");
const graduatingQuestions = catalogueQuestions(graduatingAward);
check("Graduating student: year question generated", graduatingQuestions.some((q) => q.signal === "year"));

// Regression case: the Queen's School of English 75th Anniversary Award.
// "each year" describes the recurring application deadline, not the
// student's year of study, and bare "academic" matched the program's own
// name ("Canadian Academic English Experience Program"), not a GPA/standing
// statement. Neither should generate a question.
const englishAnniversary = makeAward(
  "Awarded to students enrolled in the Canadian Academic English Experience Program on the basis of an English composition. Application is by specified English composition and application form submitted to the Queen's School of English in July of each year."
);
const englishAnniversaryQuestions = catalogueQuestions(englishAnniversary);
check("English Anniversary Award: no year question ('each year' is the deadline cycle, not the student's year)", !englishAnniversaryQuestions.some((q) => q.signal === "year"));
check("English Anniversary Award: no academic question ('Academic' is part of the program's name)", !englishAnniversaryQuestions.some((q) => q.signal === "academic"));

// A genuine "second year" condition (a different ordinal than the existing
// "upper year"/"graduating" cases above, and phrased without "entering" so
// this specifically exercises the new ordinal-anchored pattern) must still
// generate the year question.
const secondYearAward = makeAward("This award is available to a student in their second year of study in any program.");
const secondYearQuestions = catalogueQuestions(secondYearAward);
check("Second year award: year question generated", secondYearQuestions.some((q) => q.signal === "year"));

// A genuine academic-performance condition, phrased without "standing"/"gpa"/
// "average"/"grades"/"merit" so this specifically exercises the new
// phrase-anchored "academic" pattern rather than one of the other
// alternatives, must still generate the academic question.
const academicPerformanceAward = makeAward("Applicants must maintain excellent academic performance throughout their studies.");
const academicPerformanceQuestions = catalogueQuestions(academicPerformanceAward);
check("Academic performance award: academic question generated", academicPerformanceQuestions.some((q) => q.signal === "academic"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 4: Run the check script**

```bash
node scripts/check-catalogue-question-relevance.mts
```

Expected: every `check(...)` line prints `PASS:`, ending in `All checks passed.` with exit code 0. This includes all the pre-existing checks in the file (Gowan, residency, program, mailing address, dept student, Minkler, no-year-restriction, graduating) — confirm none of them flipped to FAIL, since that would mean the regex change had an unintended side effect on an already-covered case.

- [ ] **Step 5: Verify against the full live catalogue**

This step needs network access to fetch `/api/scholarships` from a running `npm run dev` server. If this sandboxed environment has no outbound network access, skip this step, say so explicitly in your report, and note that the controller will run it after this task is reviewed — do not guess or skip silently.

If network access is available, start the dev server in the background (`npm run dev &` or equivalent) and wait for it to be ready, then write this throwaway diagnostic script to `/tmp/question-relevance-diff.mts` (do NOT add it to the repo or commit it — it's a one-time comparison aid, not part of the permanent test suite):

```ts
import { catalogueRequirementSentences, type CatalogueAward } from "/Users/henrique/Documents/GitHub/qscout/app/lib/catalogue-matching.ts";

const OLD_YEAR = /entering|\byear\b|upper year|final year|\bgraduat|beyond the second|second, third|third or fourth/i;
const NEW_YEAR = /entering|\b(?:first|second|third|fourth|fifth|final|upper|senior|graduating|current)\s+year\b|\bgraduat|beyond the second|second, third|third or fourth/i;
const YEAR_EXCLUDE = /\bany year\b/i;
const OLD_ACADEMIC = /academic|gpa|average|\bstanding\b|grades|merit/i;
const NEW_ACADEMIC = /academic\s+(?:standing|performance|achievement|status|record|excellence)|gpa|average|\bstanding\b|grades|merit/i;

function matches(sentences: string[], keyword: RegExp, exclude?: RegExp): string | undefined {
  return sentences.find((sentence) => keyword.test(sentence) && !exclude?.test(sentence));
}

async function main() {
  const response = await fetch("http://localhost:3000/api/scholarships");
  const data = await response.json() as { scholarships: CatalogueAward[] };
  let changedCount = 0;
  for (const award of data.scholarships) {
    const sentences = catalogueRequirementSentences(award);
    const oldYear = matches(sentences, OLD_YEAR, YEAR_EXCLUDE);
    const newYear = matches(sentences, NEW_YEAR, YEAR_EXCLUDE);
    const oldAcademic = matches(sentences, OLD_ACADEMIC);
    const newAcademic = matches(sentences, NEW_ACADEMIC);
    if (oldYear !== newYear || oldAcademic !== newAcademic) {
      changedCount++;
      console.log(`\n${award.title} (${award.id})`);
      if (oldYear !== newYear) console.log(`  year: ${JSON.stringify(oldYear)} -> ${JSON.stringify(newYear)}`);
      if (oldAcademic !== newAcademic) console.log(`  academic: ${JSON.stringify(oldAcademic)} -> ${JSON.stringify(newAcademic)}`);
    }
  }
  console.log(`\n${changedCount} award(s) changed out of ${data.scholarships.length}.`);
}

main();
```

(Adjust the absolute import path at the top if your checkout lives somewhere other than `/Users/henrique/Documents/GitHub/qscout` — it must point at the real `app/lib/catalogue-matching.ts` so `catalogueRequirementSentences` behaves identically to the shipped code.)

Run it with `npx tsx /tmp/question-relevance-diff.mts`. For every award it reports as changed, read the `year: "old sentence" -> "new sentence"` (or `undefined` on either side) output and judge by eye: a change from a real sentence to `undefined` should be one of the false-positive patterns this fix targets (deadline-cycle "year", or "academic" as part of an unrelated phrase); a change from `undefined` to a real sentence, or from one real sentence to a different one, deserves a closer look to confirm it's not accidentally suppressing or altering a genuine match. Report what you found — the full list of changed awards and your read on each — in your task report. Delete `/tmp/question-relevance-diff.mts` when done; it must not be committed.

- [ ] **Step 6: Build and lint**

```bash
npm run build
npx eslint app scripts
```

Expected: both pass clean.

- [ ] **Step 7: Commit**

```bash
git add app/lib/catalogue-matching.ts scripts/check-catalogue-question-relevance.mts
git commit -m "Tighten year/academic question regexes to stop matching unrelated phrasing"
```
