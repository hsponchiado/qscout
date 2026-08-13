# Catalogue Eligibility Question Relevance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop `/eligibility` from asking scholarship questions that aren't actually supported by the award's published text, and show the exact published sentence behind every question it does ask.

**Architecture:** `catalogueQuestions()` in `app/lib/catalogue-matching.ts` moves from matching 7 keyword regexes against the whole flattened award blob to matching each rule against individual requirement sentences (reusing the existing `catalogueRequirementSentences()` splitter). A question is only generated when a specific sentence satisfies its rule; that sentence becomes the question's quoted evidence text, replacing today's generic helper copy. The `residency` and `program` rules are tightened to require an actual status/enrollment phrase instead of a bare keyword, since those are the two rules with confirmed false positives.

**Tech Stack:** TypeScript, no new dependencies. Verification uses a plain `.mts` script run directly with `node` (Node 22+ strips TypeScript types natively — confirmed working in this repo on Node v24), since the project has no test framework installed.

## Global Constraints

- Matching stays deterministic and regex-based — no AI/LLM calls (project principle: "Matching is currently deterministic and rules-based, not AI-generated").
- Static, hand-authored scholarships in `app/lib/scholarships-data.ts` are untouched — they don't use keyword matching.
- No new npm dependencies.
- No change to `initiallyLooksEligible()`, `catalogueRelevance()`, `programLooksRelevant()`, `yearLooksRelevant()`, or any catalogue listing/ranking logic — this plan only touches per-question generation.
- No UI redesign — `/eligibility` continues to show all applicable questions together, not a step-through wizard (explicitly confirmed out of scope).
- Evidence text format is exactly: `Published wording: "<sentence>"` using curly quotes (`“` / `”`), matching this codebase's existing typographic conventions (e.g. `&rsquo;` handling in `app/api/scholarships/route.ts`'s `clean()`).
- The public signature of `catalogueQuestions(award: CatalogueAward): CatalogueQuestion[]` does not change — `app/scholarship-check/page.tsx` calls it unchanged.

---

### Task 1: Sentence-scoped question generation with quoted evidence

**Files:**
- Modify: `app/lib/catalogue-matching.ts:161-178` (the `catalogueQuestions` function)
- Create: `scripts/check-catalogue-question-relevance.mts`

**Interfaces:**
- Consumes: `catalogueRequirementSentences(award: CatalogueAward): string[]` (already defined at `app/lib/catalogue-matching.ts:87-91`) and the `CatalogueAward` / `CatalogueQuestion` types (already defined at the top of the same file and in `app/lib/scholarships-data.ts:3-8`).
- Produces: `catalogueQuestions(award: CatalogueAward): CatalogueQuestion[]` — unchanged signature, only its internal logic and output content change. `CatalogueQuestion.helper` now always holds a quoted sentence for catalogue-sourced questions instead of generic boilerplate.

- [ ] **Step 1: Write the failing self-check script**

Create `scripts/check-catalogue-question-relevance.mts`:

```ts
import { catalogueQuestions, type CatalogueAward } from "../app/lib/catalogue-matching.ts";

function makeAward(details: string, overrides: Partial<CatalogueAward> = {}): CatalogueAward {
  return {
    id: "test-award",
    section: "Arts and Science Students",
    title: "Test Award",
    details,
    sourceUrl: "https://example.com",
    sourceLabel: "Test source",
    applicationRequired: true,
    ...overrides,
  };
}

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

// Regression case: the Gowan Foundation No. II Prize. "Canadian" describes the
// plants, not the applicant's citizenship; "Department of Biology" is a mailing
// address, not a program restriction. Neither should generate a question.
const gowan = makeAward(
  "Founded by the late Sir James R. Gowan, K.C.M.G. Awarded for the best collection of Canadian plants. The plants must be good specimens, well pressed, and mounted on regular herbarium sheets or placed in other herbarium containers. They may represent any group of higher or lower plants. The collection must be submitted to the Department of Biology before 15 December."
);
const gowanQuestions = catalogueQuestions(gowan);
check("Gowan: no residency question", !gowanQuestions.some((q) => q.signal === "residency"));
check("Gowan: no program question", !gowanQuestions.some((q) => q.signal === "program"));

// A genuine citizenship/residency clause must still generate the residency
// question, with the exact clause quoted as evidence.
const residencyAward = makeAward(
  "This scholarship recognizes academic achievement. Applicants must be a Canadian citizen or permanent resident of Canada. A minimum grade average of 80% is required."
);
const residencyQuestions = catalogueQuestions(residencyAward);
const residencyQuestion = residencyQuestions.find((q) => q.signal === "residency");
check("Residency award: residency question generated", Boolean(residencyQuestion));
check(
  "Residency award: evidence quotes the citizenship sentence",
  Boolean(residencyQuestion?.helper?.includes("Canadian citizen or permanent resident"))
);

// A genuine program/faculty restriction must still generate the program
// question, with the exact clause quoted as evidence.
const programAward = makeAward(
  "This award is open to students enrolled in the Faculty of Engineering and Applied Science. Applicants must maintain a first-class average."
);
const programQuestions = catalogueQuestions(programAward);
const programQuestion = programQuestions.find((q) => q.signal === "program");
check("Program award: program question generated", Boolean(programQuestion));
check(
  "Program award: evidence quotes the enrollment sentence",
  Boolean(programQuestion?.helper?.includes("open to students enrolled in the Faculty of Engineering"))
);

// A department mentioned only as a mailing address must not trigger a program
// question, even outside the Gowan-specific wording above.
const mailingAward = makeAward("Applications must be submitted to the Department of Biology by December 15.");
const mailingQuestions = catalogueQuestions(mailingAward);
check("Mailing address: no program question", !mailingQuestions.some((q) => q.signal === "program"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 2: Run it to verify it fails against the current implementation**

Run: `node scripts/check-catalogue-question-relevance.mts`

Expected: exit code 1, with this output (some checks pass by coincidence, most fail):

```
FAIL: Gowan: no residency question
FAIL: Gowan: no program question
PASS: Residency award: residency question generated
FAIL: Residency award: evidence quotes the citizenship sentence
PASS: Program award: program question generated
FAIL: Program award: evidence quotes the enrollment sentence
FAIL: Mailing address: no program question

5 check(s) failed.
```

(You may see a Node warning about module type on stderr — e.g. `[MODULE_TYPELESS_PACKAGE_JSON]`. That's harmless and doesn't affect the exit code or the PASS/FAIL output.)

- [ ] **Step 3: Replace `catalogueQuestions` with sentence-scoped matching**

In `app/lib/catalogue-matching.ts`, replace the current `catalogueQuestions` function (lines 161-178) with:

```ts
type SignalRule = {
  signal: string;
  label: string;
  keyword: RegExp;
  exclude?: RegExp;
};

const signalRules: SignalRule[] = [
  {
    signal: "program",
    label: "Does your program, department, or faculty match the field described?",
    keyword: /\b(students?\s+(?:currently\s+)?(?:enrolled|registered|studying|majoring)\s+in|open to students in|restricted to students in|available to students in|the faculty of|the school of|program(?:me)? of study in)\b/i,
    exclude: /\b(submit(?:ted)?|send|sent|mail(?:ed)?|deliver(?:ed)?|address(?:ed)?|apply|application)\b[^.!?]{0,20}\bto\b/i,
  },
  {
    signal: "year",
    label: "Does your current year or study stage match the award description?",
    keyword: /entering|year|upper year|final year|graduat|beyond the second|second, third|third or fourth/i,
  },
  {
    signal: "academic",
    label: "Do you meet the academic standing, GPA, or average described?",
    keyword: /academic|gpa|average|standing|grades|merit|scholarship/i,
  },
  {
    signal: "impact",
    label: "Do you have the leadership, volunteer, community, or involvement experience described?",
    keyword: /leadership|volunteer|community|extra-curricular|extracurricular|involvement|service|teamwork/i,
  },
  {
    signal: "need",
    label: "Can you demonstrate the financial need described?",
    keyword: /financial need|bursary|financial statement/i,
  },
  {
    signal: "residency",
    label: "Do you meet the citizenship or residency condition described?",
    keyword: /canadian citizen|citizen of canada|canadian national|permanent resident|resident of canada|international student|study permit|protected person|japanese national(?:ity)?|ukrainian citizen|citizens? of ukraine/i,
  },
  {
    signal: "experience",
    label: "Do you have the research, exchange, practicum, travel, submission, or portfolio item described?",
    keyword: /research|exchange|practicum|travel|field course|conference|q u b s|qubs|internship|portfolio|essay|poem|composition/i,
  },
];

export function catalogueQuestions(award: CatalogueAward): CatalogueQuestion[] {
  const sentences = catalogueRequirementSentences(award);
  const yesNo = [
    { value: "yes", label: "Yes" },
    { value: "no", label: "No" },
    { value: "unsure", label: "I’m not sure" },
  ];
  const questions: CatalogueQuestion[] = [];
  for (const rule of signalRules) {
    const evidence = sentences.find((sentence) => rule.keyword.test(sentence) && !rule.exclude?.test(sentence));
    if (!evidence) continue;
    questions.push({ id: `${award.id}-${rule.signal}`, signal: rule.signal, label: rule.label, helper: `Published wording: “${evidence}”`, options: yesNo });
  }
  return questions;
}
```

Notes on the change from the current code:
- `year`, `academic`, `impact`, `need`, and `experience` keep the exact same keyword lists as today (no reported false positives) — only `program` and `residency` are tightened, per the approved design.
- Every keyword regex now needs the `i` flag: `catalogueText()` lowercases its blob before matching, but `catalogueRequirementSentences()` returns sentences in their original casing (e.g. "Canadian", "Sir James"), so matching must be explicitly case-insensitive now.
- The `add()` closure and the `text` variable are removed — sentence lookup replaces the whole-blob check.

- [ ] **Step 4: Run the self-check script again to verify it passes**

Run: `node scripts/check-catalogue-question-relevance.mts`

Expected:

```
PASS: Gowan: no residency question
PASS: Gowan: no program question
PASS: Residency award: residency question generated
PASS: Residency award: evidence quotes the citizenship sentence
PASS: Program award: program question generated
PASS: Program award: evidence quotes the enrollment sentence
PASS: Mailing address: no program question

All checks passed.
```

Also run `npx tsc --noEmit -p .` from the repo root and confirm no output (clean compile).

- [ ] **Step 5: Commit**

```bash
git add app/lib/catalogue-matching.ts scripts/check-catalogue-question-relevance.mts
git commit -m "Fix false-positive catalogue eligibility questions and show published evidence"
```

---

## Verification

1. Run `node scripts/check-catalogue-question-relevance.mts` — all checks pass (Task 1, Step 4).
2. Run `npx tsc --noEmit -p .`, `npm run lint`, and `git diff --check` — all clean, per this project's standard pre-handoff checklist.
3. Start the dev server (`npm run dev`), open `/scholarships`, search for "Gowan," and open its eligibility check. Confirm:
   - Only the "program" question is gone if it was previously shown for the wrong reason, and the residency question no longer appears at all.
   - Every remaining question shows a `Published wording: "…"` line quoting real text from the award, not generic boilerplate.
4. Spot-check generalization across the live catalogue ("go one by one" — checking beyond just the Gowan award): with the dev server running, `fetch('http://localhost:3000/api/scholarships').then(r => r.json())` from a browser console (or `curl localhost:3000/api/scholarships`) to get the full award list, then open `/eligibility` for 4-5 other catalogue awards with varied wording (one with a real citizenship clause, one with a real program restriction, one with neither) and confirm each question set still looks correct and each shown quote is the right sentence.
5. Confirm static scholarships (the 6 flagship cards under "All routes") are unaffected — their questions and helper text are unchanged, since they don't go through `catalogueQuestions`.
