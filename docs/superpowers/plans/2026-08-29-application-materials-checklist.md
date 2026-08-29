# Application Materials Checklist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a student, right after an `/eligibility` result for a live catalogue award, a deterministic "What you'll need to apply" checklist (transcript, references, essay, etc.) extracted from the award's real published text — quoted evidence, never invented.

**Architecture:** A new pure function `catalogueApplicationChecklist` in `app/lib/catalogue-matching.ts`, following the exact same keyword-rule-against-real-sentences pattern already used by `signalRules`/`catalogueQuestions`/`catalogueChecklist` in that file. `app/scholarship-check/page.tsx` renders its output in a new section, gated to catalogue awards with a `match`/`review` result.

**Tech Stack:** Next.js App Router, React 19, TypeScript. No new dependencies, no LLM calls — deterministic regex against already-fetched catalogue text.

## Global Constraints

- Never invent an item — only list a material category whose keyword actually appears in the award's real published text, with the matching sentence quoted as evidence (spec: Data).
- Every keyword regex must be word-boundary-anchored (`\bkeyword\b`), not a plain substring match — this codebase has a documented prior bug where an unanchored `"black"` matched inside the surname "Blackburn" (CLAUDE.md, Matching model section).
- Static scholarships and the `/scholarships` catalogue page are out of scope — `/eligibility` (`app/scholarship-check/page.tsx`) only, catalogue awards only (spec: Scope).
- No LLM extraction — deterministic keyword rules only (spec: Scope).
- The existing eligibility checklist (`catalogueChecklist`/`catalogueQuestions`) and the existing raw "Requirements shown in QScout" details block are unchanged — this adds a new, separate section (spec: Scope).

---

## Task 1: `catalogueApplicationChecklist` data function

**Files:**
- Modify: `app/lib/catalogue-matching.ts` (add new exports; existing exports unchanged)
- Create: `scripts/check-catalogue-application-checklist.mts`

**Interfaces:**
- Produces: `export type ApplicationMaterial = { id: string; label: string; evidence: string }` and `export function catalogueApplicationChecklist(award: CatalogueAward): ApplicationMaterial[]`, both exported from `app/lib/catalogue-matching.ts`. Task 2 imports and calls `catalogueApplicationChecklist`.

- [ ] **Step 1: Write the failing self-check script**

Create `scripts/check-catalogue-application-checklist.mts` (run with plain `node` — confirmed against this repo's actual behavior, not just its docs: `catalogue-matching.ts`'s only cross-file import is `import type {...} from "./scholarships-data"`, which is type-only and erased before Node ever needs to resolve it at runtime, exactly like the sibling scripts `scripts/check-catalogue-checklist.mts` and `scripts/check-catalogue-question-relevance.mts`, both verified in this session to run correctly under plain `node` despite one of them having a stale `npx tsx` header comment — do not copy that stale comment):

```ts
import { catalogueApplicationChecklist, type CatalogueAward } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

function award(details: string): CatalogueAward {
  return {
    id: "test-award",
    section: "Test Section",
    title: "Test Award",
    details,
    sourceUrl: "https://example.com",
    sourceLabel: "Test source",
    applicationRequired: true,
  };
}

// Each rule fires on real matching text and quotes the matching sentence.
const transcriptAward = award("Applicants must submit an official transcript. The deadline is March 1.");
const transcriptItems = catalogueApplicationChecklist(transcriptAward);
check("transcript rule fires on matching text", transcriptItems.some((item) => item.id === "transcript"));
check(
  "transcript item quotes the actual matching sentence as evidence",
  transcriptItems.find((item) => item.id === "transcript")?.evidence === "Applicants must submit an official transcript."
);

const referenceAward = award("Two letters of reference are required from academic staff.");
check("reference rule fires on 'letters of reference'", catalogueApplicationChecklist(referenceAward).some((item) => item.id === "reference"));

const recommendationAward = award("A recommendation letter from your supervisor is required.");
check("reference rule also fires on 'recommendation letter'", catalogueApplicationChecklist(recommendationAward).some((item) => item.id === "reference"));

const essayAward = award("Submit a 500-word personal statement describing your goals.");
check("statement rule fires on 'personal statement'", catalogueApplicationChecklist(essayAward).some((item) => item.id === "statement"));

const resumeAward = award("Include a current resume with your application.");
check("resume rule fires on 'resume'", catalogueApplicationChecklist(resumeAward).some((item) => item.id === "resume"));

const enrolmentAward = award("Proof of enrolment is required at the time of application.");
check("proof-of-enrollment rule fires on 'proof of enrolment'", catalogueApplicationChecklist(enrolmentAward).some((item) => item.id === "proof-of-enrollment"));

const solusAward = award("Apply through the Financial Aid and Awards Profile in SOLUS.");
check("financial-aid-profile rule fires", catalogueApplicationChecklist(solusAward).some((item) => item.id === "financial-aid-profile"));

const nominationAward = award("Candidates are nominated by their home department; there is no self-application.");
check("nomination rule fires on 'nominated'", catalogueApplicationChecklist(nominationAward).some((item) => item.id === "nomination"));

const portfolioAward = award("A portfolio of creative work must accompany the application.");
check("portfolio rule fires", catalogueApplicationChecklist(portfolioAward).some((item) => item.id === "portfolio"));

const separateApplicationAward = award("A separate application form is available from the faculty office.");
check("separate-application rule fires", catalogueApplicationChecklist(separateApplicationAward).some((item) => item.id === "separate-application"));

const interviewAward = award("Shortlisted candidates will be invited to an interview.");
check("interview rule fires", catalogueApplicationChecklist(interviewAward).some((item) => item.id === "interview"));

// Word-boundary anchoring: must not fire on a substring match inside an unrelated word.
const substringTrapAward = award("This award was established by the Interviewski family foundation.");
check(
  "interview rule does NOT fire on a substring match inside an unrelated word ('Interviewski')",
  !catalogueApplicationChecklist(substringTrapAward).some((item) => item.id === "interview")
);

// Honest empty state: no recognized material mentioned anywhere. Deliberately avoids every
// keyword above, including as a substring of a negated phrase (e.g. do NOT use wording like
// "no separate application is needed" here -- it still contains the literal substring
// "separate application" and would incorrectly fire that rule, since this extraction is
// keyword-presence-only and can't distinguish negation, per the spec's documented Edge Cases).
const noMaterialsAward = award("This award is granted automatically to eligible students based on their admission average alone.");
check(
  "an award mentioning no recognized material returns an empty array, not a fabricated default",
  catalogueApplicationChecklist(noMaterialsAward).length === 0
);

// Multiple materials in one award, all correctly identified.
const multiAward = award("Submit a transcript, two reference letters, and a personal statement by the deadline.");
const multiItems = catalogueApplicationChecklist(multiAward);
check(
  "an award mentioning multiple materials returns all of them",
  multiItems.some((item) => item.id === "transcript") &&
    multiItems.some((item) => item.id === "reference") &&
    multiItems.some((item) => item.id === "statement")
);
check("multiple materials are each returned exactly once", multiItems.length === 3);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
} else {
  console.log("\nAll checks passed.");
}
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node scripts/check-catalogue-application-checklist.mts`
Expected: FAIL — `catalogueApplicationChecklist is not a function` (or similar; the export doesn't exist yet).

- [ ] **Step 3: Write the minimal implementation**

In `app/lib/catalogue-matching.ts`, add (near the existing `signalRules`/`catalogueChecklist` definitions — after `catalogueChecklist`'s closing brace is a reasonable location, keeping all the catalogue-text-extraction-style functions grouped together):

```ts
export type ApplicationMaterial = {
  id: string;
  label: string;
  evidence: string;
};

type ApplicationMaterialRule = {
  id: string;
  label: string;
  keyword: RegExp;
};

const applicationMaterialRules: ApplicationMaterialRule[] = [
  { id: "transcript", label: "Academic transcript", keyword: /\btranscripts?\b/i },
  { id: "reference", label: "Reference or recommendation letter", keyword: /\breference letters?\b|\bletters? of reference\b|\bletters? of recommendation\b|\brecommendation letters?\b/i },
  { id: "statement", label: "Personal statement or essay", keyword: /\bpersonal statement\b|\bstatement of intent\b|\bletter of intent\b|\bessay\b|\bwritten submission\b|\bcover letter\b/i },
  { id: "resume", label: "Resume or CV", keyword: /\bresumes?\b|\bcurriculum vitae\b|\bcv\b/i },
  { id: "proof-of-enrollment", label: "Proof of enrolment or registration", keyword: /\bproof of (?:enrolment|enrollment|registration)\b|\bconfirmation of enrolment\b/i },
  { id: "financial-aid-profile", label: "SOLUS Financial Aid & Awards Profile", keyword: /\bfinancial aid and awards profile\b|\bsolus\b/i },
  { id: "nomination", label: "Faculty or department nomination", keyword: /\bnominat(?:e|ed|es|ion|ions)\b/i },
  { id: "portfolio", label: "Portfolio or work samples", keyword: /\bportfolio\b/i },
  { id: "separate-application", label: "Separate application form", keyword: /\bseparate application\b|\bapplication form\b/i },
  { id: "interview", label: "Interview", keyword: /\binterview\b/i },
];

export function catalogueApplicationChecklist(award: CatalogueAward): ApplicationMaterial[] {
  const sentences = catalogueRequirementSentences(award);
  const items: ApplicationMaterial[] = [];
  for (const rule of applicationMaterialRules) {
    const evidence = sentences.find((sentence) => rule.keyword.test(sentence));
    if (!evidence) continue;
    items.push({ id: rule.id, label: rule.label, evidence });
  }
  return items;
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `node scripts/check-catalogue-application-checklist.mts`
Expected: every line starts with `PASS:`, final line `All checks passed.`, exit code 0.

- [ ] **Step 5: Commit**

```bash
git add app/lib/catalogue-matching.ts scripts/check-catalogue-application-checklist.mts
git commit -m "feat: add catalogueApplicationChecklist for per-award application materials"
```

---

## Task 2: Render the checklist on `/eligibility`

**Files:**
- Modify: `app/scholarship-check/page.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Consumes: `catalogueApplicationChecklist`, `type ApplicationMaterial` from `app/lib/catalogue-matching.ts` (Task 1).

- [ ] **Step 1: Add the import and computed value**

In `app/scholarship-check/page.tsx`, add `catalogueApplicationChecklist` to the existing import from `../lib/catalogue-matching`:

```ts
import {
  catalogueApplicationChecklist,
  catalogueApplicationHint,
  catalogueEvaluation,
  catalogueQuestions,
  catalogueRequirementSentences,
  emptyContext,
  initiallyLooksEligible,
  type CatalogueAward,
  type ScholarshipContext,
} from "../lib/catalogue-matching";
```

Add a new `useMemo` for the materials list, placed right after the existing `award` `useMemo` (the one that resolves `staticScholarship`/`catalogueAward` into `ResolvedAward`):

```ts
const materials = useMemo(
  () => (catalogueAward ? catalogueApplicationChecklist(catalogueAward) : []),
  [catalogueAward]
);
```

- [ ] **Step 2: Render the new section**

Find this line (the existing result block):

```tsx
{resultRevealed && <div className={`scholarship-check-result ${evaluation.status}`}><strong>{statusCopy[evaluation.status].resultTitle}</strong><span>{statusCopy[evaluation.status].resultBody} Always review the official award requirements before applying.</span></div>}
```

Add immediately after it (before the existing `<details className="scholarship-check-requirements">` line):

```tsx
{resultRevealed && award.kind === "catalogue" && evaluation.status !== "not-eligible" && (
  <div className="scholarship-check-materials">
    <h3>What you’ll need to apply</h3>
    {materials.length > 0
      ? <ul>{materials.map((item) => <li key={item.id}><b>{item.label}</b><small>Published wording: “{item.evidence}”</small></li>)}</ul>
      : <p>This award’s published page doesn’t specify supporting materials beyond the application itself — check the official page for full instructions.</p>}
  </div>
)}
```

Use the literal curly characters shown above (`’` for apostrophes, `“`/`”` for the evidence quote) — write them directly in the source, not HTML entities like `&apos;`/`&quot;`. This matches every other apostrophe/quote already in this codebase (e.g. `AuthScreen.tsx`'s "Queen’s") and avoids a real bug hit earlier in this project, where `&apos;` entities decoded back to plain straight quotes at runtime instead of the intended curly ones.

- [ ] **Step 3: Add the CSS**

In `app/globals.css`, add near the existing `.scholarship-check-requirements` rules (same file, that's where all `.scholarship-check-*` rules already live):

```css
.scholarship-check-materials{border-top:1px solid var(--qc-57);margin-top:22px;padding-top:14px}
.scholarship-check-materials h3{color:var(--qc-98);font-size:12px;font-weight:700;margin:0 0 11px}
.scholarship-check-materials ul{color:var(--qc-89);font-size:12px;line-height:1.5;margin:0;padding-left:19px}
.scholarship-check-materials li+li{margin-top:9px}
.scholarship-check-materials li b{color:var(--qc-93);display:block;font-weight:700}
.scholarship-check-materials li small{color:var(--qc-89);display:block;font-size:11px;font-style:italic;margin-top:2px}
.scholarship-check-materials p{color:var(--qc-89);font-size:12px;line-height:1.5;margin:0}
```

This matches the exact token usage and structural pattern of the existing `.scholarship-check-requirements`/`.scholarship-check-meta b` rules in the same file (`--qc-57` border, `--qc-98`/`--qc-89`/`--qc-93` text colors), so the new section looks like it was always part of this page.

- [ ] **Step 4: Verify it compiles and lints**

Run: `npm run build`
Expected: succeeds, no type errors.

Run: `npm run lint`
Expected: same 7 pre-existing warnings elsewhere in the repo, 0 new ones.

- [ ] **Step 5: Manual verification**

Run `npm run dev`, then:

1. Open `/scholarships`, find a catalogue (live) award, click through to its `/eligibility` check.
2. Answer the questions so the result is `match` (or `review`); click "Check eligibility."
3. Confirm the new "What you'll need to apply" section appears between the result box and the existing "Requirements shown in QScout" details, listing only materials whose wording actually appears in that award's real published text — cross-check by expanding the existing "Requirements shown in QScout" details and confirming each listed material's quoted evidence sentence really is in there.
4. Find (or answer questions to reach) a `not-eligible` result on a catalogue award; confirm the new section does NOT appear.
5. Open a static (non-catalogue) scholarship's `/eligibility` check; confirm the new section does NOT appear there either (static awards keep only their existing "Requirements shown in QScout" list).
6. Find a live catalogue award whose text mentions none of the ten recognized materials (if none exists among current live awards, temporarily test by checking the empty-state renders correctly via the self-check script's own empty-award case from Task 1 — the important thing is confirming the empty-state copy renders correctly somewhere, not necessarily finding a real award that triggers it); confirm the honest fallback message renders, not a blank section or an error.
7. Check both light and dark theme; confirm the new section's colors look correct in both (it only uses existing `--qc-*` tokens already verified theme-aware elsewhere on this same page).

- [ ] **Step 6: Commit**

```bash
git add app/scholarship-check/page.tsx app/globals.css
git commit -m "feat: show application materials checklist on the eligibility result"
```

---

## Task 3: Documentation and final verification

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: nothing new — this task only documents what Tasks 1-2 built.

- [ ] **Step 1: Update the "Matching model" section**

Find the paragraph in CLAUDE.md that describes `app/lib/catalogue-matching.ts`'s `signalRules` (the one starting "The catalogue signal set (`app/lib/catalogue-matching.ts`'s `signalRules`) currently covers 8 conditions..."). Add a new paragraph immediately after it:

```markdown
A separate, distinct extraction — `catalogueApplicationChecklist` and its `applicationMaterialRules` list, same file — identifies which application *materials* (transcript, reference letters, personal statement, resume, proof of enrolment, the SOLUS Financial Aid & Awards Profile, nomination, portfolio, a separate application form, interview) a live catalogue award's published text actually mentions, each with a quoted evidence sentence. This is unrelated to the eligibility `signalRules`/`catalogueChecklist` above — one asks "do you meet this condition," the other asks "what do you need to prepare" — and only ever lists a material whose keyword genuinely appears in the award's real text; an award mentioning none of the ten recognized categories gets an honest empty-state message instead of a fabricated default list. Rendered on `/eligibility` (`app/scholarship-check/page.tsx`) for catalogue awards with a `match`/`review` result only. Self-checked by `scripts/check-catalogue-application-checklist.mts` (run with plain `node`, same as its sibling `check-catalogue-*.mts` scripts). Deliberately out of scope for v1: the 6 static scholarships (which already have their own hand-curated, eligibility-phrased `requirements` arrays) and any preview of this checklist on the `/scholarships` catalogue browsing page — `/eligibility` only.
```

- [ ] **Step 2: Add a "Verification before handing off" checklist item**

Find the numbered list in the "Verification before handing off a change" section (the one with items like "18. For changes to `app/lib/teaser-cards.ts`..." and "19. For changes to `app/lib/auth-throttle.ts`..."). Add a new item continuing that numbering:

```markdown
20. For changes to the application materials checklist (`applicationMaterialRules`/`catalogueApplicationChecklist` in `app/lib/catalogue-matching.ts`): run `node scripts/check-catalogue-application-checklist.mts`.
```

(Use the actual next number in sequence — read the file to confirm what the last item's number currently is before adding this, since other work may have added items since this plan was written.)

- [ ] **Step 3: Full verification pass**

Run: `npm run build`
Expected: succeeds.

Run: `npm run lint`
Expected: succeeds, same pre-existing warning count as before this feature (no new warnings).

Run: `node scripts/check-catalogue-application-checklist.mts`
Expected: `All checks passed.`

Run: `git diff --check`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: document the application materials checklist in CLAUDE.md"
```
