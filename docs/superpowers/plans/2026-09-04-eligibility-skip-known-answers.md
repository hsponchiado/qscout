# Eligibility Skip-Known-Answers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop `/eligibility` from re-asking questions QScout already has a confident answer to from the student's profile — show those as a read-only resolved line instead of an interactive dropdown, for both static and catalogue awards.

**Architecture:** Two small pure-logic additions (a shared `deriveStaticAnswers` export and a new `catalogueProfileDefaults` function, both already-established patterns in `app/lib/`), then one integration task wiring both into `/eligibility`'s existing answer-seeding and question-rendering code.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript.

## Global Constraints

- A question is "resolved" (read-only) only when a freshly-recomputed profile-only default is a definite value (not `"unsure"`, not absent) AND the question's current stored answer equals that fresh default — never for an ambiguous/mismatched/unset profile field.
- Catalogue signals `impact` and `experience` never resolve from profile alone (no profile field covers them) — they must always render as normal interactive questions.
- `evaluate()`'s (static) and `catalogueEvaluation()`'s (catalogue) pass/fail logic is unchanged — a resolved question still contributes the exact same answer value it always would have; only rendering changes.
- `app/lib/scholarships-data.ts` needs `ScholarshipContext`'s type from `app/lib/catalogue-matching.ts`, which already imports types from `scholarships-data.ts` — use `import type` (not a value import) on the `scholarships-data.ts` side so this stays a compile-time-only cycle with no runtime circular-import risk.
- No change to `/scholarships`' own card list behavior, the checklist UI on catalogue cards, onboarding, or Settings.

---

### Task 1: Export `deriveStaticAnswers` and add `isResolvedFromProfile`

**Files:**
- Modify: `app/lib/scholarships-data.ts` (add import, add `deriveStaticAnswers`, add `isResolvedFromProfile`)
- Modify: `app/scholarships/page.tsx:1-13,68-137` (remove the local `deriveStaticAnswers`, import it instead)
- Create: `scripts/check-eligibility-defaults.mts`

**Interfaces:**
- Produces: `deriveStaticAnswers(context: ScholarshipContext): Record<string, Record<string, AnswerValue>>` and `isResolvedFromProfile(currentValue: AnswerValue | undefined, profileDefault: AnswerValue | undefined): boolean`, both exported from `app/lib/scholarships-data.ts`. Task 3 imports both.

- [ ] **Step 1: Add the `ScholarshipContext` type import**

At the very top of `app/lib/scholarships-data.ts` (currently starting directly with `export type AnswerValue = string;`), add this line before everything else:

```ts
import type { ScholarshipContext } from "./catalogue-matching";

```

- [ ] **Step 2: Move `deriveStaticAnswers` into `scholarships-data.ts`**

In `app/scholarships/page.tsx`, find this function (currently at lines 68-137):

```ts
function deriveStaticAnswers(context: ScholarshipContext): Record<string, Record<string, AnswerValue>> {
  const stage = context.studyStage;
  const knownStage = stage === "current-undergrad" || stage === "entering-undergrad" || stage === "graduate";
  const hasEligibilityGroup = (context.eligibilityGroups?.length ?? 0) > 0;
  const isVarsityAthlete = context.eligibilityGroups?.includes("Varsity athlete") ?? false;
  return {
    "general-bursary": {
      enrolled: stage === "current-undergrad" ? "yes" : "unsure",
      need: context.financialNeed ?? "unsure",
      aid: "unsure",
      residency: context.residency,
      fullTime: "unsure",
    },
    "admission-bursaries": {
      firstPostsecondary: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      enteringFirstYear: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      need: context.financialNeed ?? "unsure",
      residency: context.residency,
    },
    "commitment-bursary": {
      enteringFirstYear: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      need: context.financialNeed ?? "unsure",
      group: hasEligibilityGroup ? "yes" : "unsure",
      residency: "unsure",
    },
    "automatic-awards": {
      stage: stage === "graduate" ? "graduate" : stage === "entering-undergrad" ? "entering" : stage === "current-undergrad" ? "current" : "unsure",
      academic: context.academicStanding === "strong" ? "strong" : "unsure",
      registered: "unsure",
    },
    "ogs": {
      graduate: stage === "graduate" ? "yes" : knownStage ? "no" : "unsure",
      year: "unsure",
      academic: context.academicStanding === "strong" ? "yes" : "unsure",
      residency: context.residency === "international" ? "visa" : context.residency === "canadian" || context.residency === "permanent-resident" ? "canadian-pr" : "unsure",
    },
    "athletic-awards": {
      student: stage === "current-undergrad" ? "yes" : "unsure",
      varsity: isVarsityAthlete ? "yes" : "unsure",
      academic: "unsure",
    },
    "ontario-indigenous-bursary": {
      identify: context.eligibilityGroups?.includes("Indigenous student") ? "yes" : "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "ontario-first-generation-bursary": {
      firstGen: context.eligibilityGroups?.includes("First-generation university student") ? "yes" : "unsure",
      firstEntry: "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "bill-7-award": {
      identify: context.eligibilityGroups?.includes("2SLGBTQ+ student") ? "yes" : "unsure",
      firstProgram: "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "telus-student-bursary": {
      age: "unsure",
      firstDegree: "unsure",
      programLength: "unsure",
      socialImpact: "unsure",
      criticalNeed: context.financialNeed ?? "unsure",
    },
    "cnf-nursing-bursary": {
      nursing: "unsure",
      citizenship: context.residency === "international" ? "other" : context.residency === "canadian" || context.residency === "permanent-resident" ? context.residency : "unsure",
      progress: "unsure",
      need: context.financialNeed ?? "unsure",
    },
  };
}
```

Delete it from `app/scholarships/page.tsx` entirely (its call site later in the same file, `const defaults = deriveStaticAnswers(context);`, stays as-is — it will resolve via the new import you add in Step 4).

Paste the exact same function body into `app/lib/scholarships-data.ts`, adding the word `export` in front, at the end of the file (after the existing `scholarships` array's closing `];`):

```ts

export function deriveStaticAnswers(context: ScholarshipContext): Record<string, Record<string, AnswerValue>> {
  const stage = context.studyStage;
  const knownStage = stage === "current-undergrad" || stage === "entering-undergrad" || stage === "graduate";
  const hasEligibilityGroup = (context.eligibilityGroups?.length ?? 0) > 0;
  const isVarsityAthlete = context.eligibilityGroups?.includes("Varsity athlete") ?? false;
  return {
    "general-bursary": {
      enrolled: stage === "current-undergrad" ? "yes" : "unsure",
      need: context.financialNeed ?? "unsure",
      aid: "unsure",
      residency: context.residency,
      fullTime: "unsure",
    },
    "admission-bursaries": {
      firstPostsecondary: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      enteringFirstYear: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      need: context.financialNeed ?? "unsure",
      residency: context.residency,
    },
    "commitment-bursary": {
      enteringFirstYear: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      need: context.financialNeed ?? "unsure",
      group: hasEligibilityGroup ? "yes" : "unsure",
      residency: "unsure",
    },
    "automatic-awards": {
      stage: stage === "graduate" ? "graduate" : stage === "entering-undergrad" ? "entering" : stage === "current-undergrad" ? "current" : "unsure",
      academic: context.academicStanding === "strong" ? "strong" : "unsure",
      registered: "unsure",
    },
    "ogs": {
      graduate: stage === "graduate" ? "yes" : knownStage ? "no" : "unsure",
      year: "unsure",
      academic: context.academicStanding === "strong" ? "yes" : "unsure",
      residency: context.residency === "international" ? "visa" : context.residency === "canadian" || context.residency === "permanent-resident" ? "canadian-pr" : "unsure",
    },
    "athletic-awards": {
      student: stage === "current-undergrad" ? "yes" : "unsure",
      varsity: isVarsityAthlete ? "yes" : "unsure",
      academic: "unsure",
    },
    "ontario-indigenous-bursary": {
      identify: context.eligibilityGroups?.includes("Indigenous student") ? "yes" : "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "ontario-first-generation-bursary": {
      firstGen: context.eligibilityGroups?.includes("First-generation university student") ? "yes" : "unsure",
      firstEntry: "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "bill-7-award": {
      identify: context.eligibilityGroups?.includes("2SLGBTQ+ student") ? "yes" : "unsure",
      firstProgram: "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "telus-student-bursary": {
      age: "unsure",
      firstDegree: "unsure",
      programLength: "unsure",
      socialImpact: "unsure",
      criticalNeed: context.financialNeed ?? "unsure",
    },
    "cnf-nursing-bursary": {
      nursing: "unsure",
      citizenship: context.residency === "international" ? "other" : context.residency === "canadian" || context.residency === "permanent-resident" ? context.residency : "unsure",
      progress: "unsure",
      need: context.financialNeed ?? "unsure",
    },
  };
}

export function isResolvedFromProfile(currentValue: AnswerValue | undefined, profileDefault: AnswerValue | undefined): boolean {
  if (profileDefault === undefined || profileDefault === "unsure") return false;
  return currentValue === profileDefault;
}
```

- [ ] **Step 3: Update `app/scholarships/page.tsx`'s import**

Find this import line:

```ts
import { scholarships, statusText, staticLooksEligible, type AnswerValue, type Evaluation, type EvaluationStatus, type ScholarshipDefinition } from "../lib/scholarships-data";
```

Replace with (only `deriveStaticAnswers` added to the named imports):

```ts
import { deriveStaticAnswers, scholarships, statusText, staticLooksEligible, type AnswerValue, type Evaluation, type EvaluationStatus, type ScholarshipDefinition } from "../lib/scholarships-data";
```

- [ ] **Step 4: Write the failing test**

Create `scripts/check-eligibility-defaults.mts`:

```ts
// Run with: npx tsx scripts/check-eligibility-defaults.mts (plain "node" can't resolve scholarships-data.ts's extensionless import of ./catalogue-matching)
import { deriveStaticAnswers, isResolvedFromProfile } from "../app/lib/scholarships-data.ts";
import { emptyContext, type ScholarshipContext } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const withFinancialNeed: ScholarshipContext = { ...emptyContext, financialNeed: "yes" };
const defaults = deriveStaticAnswers(withFinancialNeed);
check("deriveStaticAnswers resolves financial need to yes when profile says yes", defaults["general-bursary"].need === "yes");

const withoutFinancialNeed: ScholarshipContext = { ...emptyContext, financialNeed: "unsure" };
const unresolvedDefaults = deriveStaticAnswers(withoutFinancialNeed);
check("deriveStaticAnswers leaves financial need unsure when profile doesn't know", unresolvedDefaults["general-bursary"].need === "unsure");

check("isResolvedFromProfile is true when current value matches a definite default", isResolvedFromProfile("yes", "yes") === true);
check("isResolvedFromProfile is false when current value differs from the default", isResolvedFromProfile("no", "yes") === false);
check("isResolvedFromProfile is false when the default itself is unsure", isResolvedFromProfile("unsure", "unsure") === false);
check("isResolvedFromProfile is false when there is no default at all", isResolvedFromProfile("yes", undefined) === false);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 5: Run test to verify it fails**

Run: `npx tsx scripts/check-eligibility-defaults.mts`
Expected: fails with a module-not-found or "no exported member" error, since `deriveStaticAnswers`/`isResolvedFromProfile` don't exist in `scholarships-data.ts` yet if you haven't done Steps 1-3 yet. (If you're following these steps in order, Steps 1-3 already happened — in that case this step instead confirms the test passes immediately; either order is fine as long as you end with a passing test, but doing Steps 1-3 first then treating this as your passing-test confirmation is the simpler path. Either way, do not skip actually running it.)

- [ ] **Step 6: Run test to verify it passes**

Run: `npx tsx scripts/check-eligibility-defaults.mts`
Expected: all `PASS:` lines, ending with `All checks passed.`

- [ ] **Step 7: Run build and lint**

Run: `npm run build`
Expected: succeeds, no type errors.

Run: `npm run lint`
Expected: same pre-existing warning count as before this task.

- [ ] **Step 8: Commit**

```bash
git add app/lib/scholarships-data.ts app/scholarships/page.tsx scripts/check-eligibility-defaults.mts
git commit -m "Export deriveStaticAnswers and add isResolvedFromProfile"
```

---

### Task 2: `catalogueProfileDefaults`

**Files:**
- Modify: `app/lib/catalogue-matching.ts` (add `catalogueProfileDefaults`)
- Modify: `scripts/check-eligibility-defaults.mts` (append tests)

**Interfaces:**
- Consumes: the file's existing private `resolveSignal`, `catalogueText`, `catalogueRequirementSentences`, `signalRules` (all already in `catalogue-matching.ts`, no new exports needed for them).
- Produces: `catalogueProfileDefaults(award: CatalogueAward, context: ScholarshipContext): Record<string, AnswerValue>`, exported from `app/lib/catalogue-matching.ts`. Task 3 imports this.

- [ ] **Step 1: Write the failing test**

Append to the end of `scripts/check-eligibility-defaults.mts` (before the final `if (failures > 0) { ... }` block — move that block to the very end after these new checks, or just add the new checks above it; either way, the exit/summary logic must run last):

First, add `catalogueProfileDefaults` and `type CatalogueAward` to the existing `catalogue-matching.ts` import line at the top of the script:

```ts
import { catalogueProfileDefaults, emptyContext, type CatalogueAward, type ScholarshipContext } from "../app/lib/catalogue-matching.ts";
```

(this replaces the script's current `import { emptyContext, type ScholarshipContext } from "../app/lib/catalogue-matching.ts";` line from Task 1)

Then, before the final `if (failures > 0) { ... }` summary block, add:

```ts
function award(details: string): CatalogueAward {
  return { id: "test-award", section: "Test", title: "Test Award", details, sourceUrl: "https://example.com", sourceLabel: "Test", applicationRequired: false };
}

const residencyAward = award("Open to Canadian citizens and permanent residents.");
const matchingResidency: ScholarshipContext = { ...emptyContext, residency: "canadian" };
const mismatchedResidency: ScholarshipContext = { ...emptyContext, residency: "international" };
const unsetResidency: ScholarshipContext = { ...emptyContext, residency: "unsure" };

const matchDefaults = catalogueProfileDefaults(residencyAward, matchingResidency);
check("catalogueProfileDefaults resolves a matching residency signal to yes", matchDefaults[`${residencyAward.id}-residency`] === "yes");

const mismatchDefaults = catalogueProfileDefaults(residencyAward, mismatchedResidency);
check("catalogueProfileDefaults leaves a mismatched residency signal unresolved (not yes, not no)", mismatchDefaults[`${residencyAward.id}-residency`] === undefined);

const unsetDefaults = catalogueProfileDefaults(residencyAward, unsetResidency);
check("catalogueProfileDefaults leaves an unset residency signal unresolved", unsetDefaults[`${residencyAward.id}-residency`] === undefined);

const impactAward = award("Demonstrated leadership and community impact required.");
const anyContext: ScholarshipContext = { ...emptyContext, residency: "canadian", financialNeed: "yes" };
const impactDefaults = catalogueProfileDefaults(impactAward, anyContext);
check("catalogueProfileDefaults never resolves the impact signal (no profile field covers it)", impactDefaults[`${impactAward.id}-impact`] === undefined);
```

The `award()` helper's return type is exactly `CatalogueAward`'s full shape (`id`, `section`, `title`, `details`, `sourceUrl`, `sourceLabel`, `applicationRequired` — `audience` is optional and can be omitted) — no other fields exist on this type, so this object type-checks as written.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx scripts/check-eligibility-defaults.mts`
Expected: fails — `catalogueProfileDefaults` doesn't exist yet in `catalogue-matching.ts`.

- [ ] **Step 3: Write the implementation**

In `app/lib/catalogue-matching.ts`, add this new exported function immediately after the existing `catalogueQuestions` function (which ends around the line `return questions;\n}`):

```ts
export function catalogueProfileDefaults(award: CatalogueAward, context: ScholarshipContext): Record<string, AnswerValue> {
  const text = catalogueText(award);
  const sentences = catalogueRequirementSentences(award);
  const defaults: Record<string, AnswerValue> = {};
  for (const rule of signalRules) {
    const evidence = sentences.find((sentence) => rule.keyword.test(sentence) && !rule.exclude?.test(sentence));
    if (!evidence) continue;
    if (resolveSignal(rule.signal, context, undefined, evidence, text) === "met") {
      defaults[`${award.id}-${rule.signal}`] = "yes";
    }
  }
  return defaults;
}
```

This must be placed textually *after* `resolveSignal`'s definition in the file (function declarations are hoisted in TypeScript/JavaScript within a module, so placement doesn't actually affect whether it compiles, but placing it near `catalogueQuestions` — which it mirrors — and after `resolveSignal` keeps the file's reading order sensible; if your editor or the diff tooling makes inserting it there awkward, placing it directly after `resolveSignal`'s own closing brace instead is equally correct).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx scripts/check-eligibility-defaults.mts`
Expected: all `PASS:` lines, ending with `All checks passed.`

- [ ] **Step 5: Run build and lint**

Run: `npm run build`
Expected: succeeds, no type errors.

Run: `npm run lint`
Expected: same pre-existing warning count as before this task.

- [ ] **Step 6: Commit**

```bash
git add app/lib/catalogue-matching.ts scripts/check-eligibility-defaults.mts
git commit -m "Add catalogueProfileDefaults"
```

---

### Task 3: Wire profile defaults into `/eligibility` and render resolved questions

**Files:**
- Modify: `app/scholarship-check/page.tsx` (import both new functions, seed `answers` from profile defaults, add resolved-question rendering)
- Modify: `app/globals.css` (append CSS for the resolved-row style)

**Interfaces:**
- Consumes: `deriveStaticAnswers`, `isResolvedFromProfile` from `../lib/scholarships-data` (Task 1); `catalogueProfileDefaults` from `../lib/catalogue-matching` (Task 2).

- [ ] **Step 1: Update imports**

In `app/scholarship-check/page.tsx`, find:

```ts
import { scholarships, type AnswerValue, type Evaluation, type ScholarshipQuestion } from "../lib/scholarships-data";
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

Replace with:

```ts
import { deriveStaticAnswers, isResolvedFromProfile, scholarships, type AnswerValue, type Evaluation, type ScholarshipQuestion } from "../lib/scholarships-data";
import {
  catalogueApplicationChecklist,
  catalogueApplicationHint,
  catalogueEvaluation,
  catalogueProfileDefaults,
  catalogueQuestions,
  catalogueRequirementSentences,
  emptyContext,
  initiallyLooksEligible,
  type CatalogueAward,
  type ScholarshipContext,
} from "../lib/catalogue-matching";
```

- [ ] **Step 2: Add `revealedQuestionIds` state**

Find:

```ts
  const [checkAttempted, setCheckAttempted] = useState(false);
  const [resultRevealed, setResultRevealed] = useState(false);
```

Replace with:

```ts
  const [checkAttempted, setCheckAttempted] = useState(false);
  const [resultRevealed, setResultRevealed] = useState(false);
  const [revealedQuestionIds, setRevealedQuestionIds] = useState<Set<string>>(new Set());
```

- [ ] **Step 3: Compute `profileDefaults`**

Find the `award` `useMemo` block (it currently ends with `return null;\n  }, [staticScholarship, catalogueAward, context]);`). Immediately after that `useMemo` block (and before the existing `const materials = useMemo(...)` block), add a new `useMemo`:

```ts
  const profileDefaults: Record<string, AnswerValue> = useMemo(() => {
    if (!award) return {};
    if (award.kind === "static" && staticScholarship) return deriveStaticAnswers(context)[staticScholarship.id] ?? {};
    if (catalogueAward) return catalogueProfileDefaults(catalogueAward, context);
    return {};
  }, [award, staticScholarship, catalogueAward, context]);
```

- [ ] **Step 4: Seed `answers` from `profileDefaults`**

Find:

```ts
  useEffect(() => {
    if (!award) return;
    const saved = readJson<Record<string, Record<string, string>>>(window.localStorage.getItem(storageKey) ?? window.sessionStorage.getItem(storageKey), {});
    setAnswers(saved[award.id] ?? {});
  }, [award?.id, storageKey]);
```

Replace with:

```ts
  useEffect(() => {
    if (!award) return;
    const saved = readJson<Record<string, Record<string, string>>>(window.localStorage.getItem(storageKey) ?? window.sessionStorage.getItem(storageKey), {});
    setAnswers({ ...profileDefaults, ...(saved[award.id] ?? {}) });
  }, [award?.id, storageKey, profileDefaults]);
```

- [ ] **Step 5: Render resolved questions as read-only**

Find this line (the question-rendering block):

```tsx
      <div className="scholarship-check-questions">{award.questions.map((question) => { const unanswered = checkAttempted && !answers[question.id]; return <label className={unanswered ? "unanswered" : ""} data-question-id={question.id} key={question.id}>{question.label}{question.helper && <small>{question.helper}</small>}{unanswered && <small className="scholarship-check-required">Choose an answer to continue.</small>}<select className={unanswered ? "unanswered" : ""} value={answers[question.id] ?? ""} onChange={(event) => { setAnswers((current) => ({ ...current, [question.id]: event.target.value })); setResultRevealed(false); }}><option value="" disabled>Choose an answer</option>{question.options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>; })}</div>
```

Replace with:

```tsx
      <div className="scholarship-check-questions">{award.questions.map((question) => { const resolved = isResolvedFromProfile(answers[question.id], profileDefaults[question.id]) && !revealedQuestionIds.has(question.id); if (resolved) { const resolvedLabel = question.options.find((option) => option.value === answers[question.id])?.label ?? answers[question.id]; return <div className="scholarship-check-resolved" data-question-id={question.id} key={question.id}><span className="scholarship-check-resolved-question">{question.label}</span><span className="scholarship-check-resolved-answer">{resolvedLabel}</span><span className="scholarship-check-resolved-source">From your profile</span><button type="button" className="scholarship-check-resolved-edit" onClick={() => setRevealedQuestionIds((current) => new Set(current).add(question.id))}>Edit</button></div>; } const unanswered = checkAttempted && !answers[question.id]; return <label className={unanswered ? "unanswered" : ""} data-question-id={question.id} key={question.id}>{question.label}{question.helper && <small>{question.helper}</small>}{unanswered && <small className="scholarship-check-required">Choose an answer to continue.</small>}<select className={unanswered ? "unanswered" : ""} value={answers[question.id] ?? ""} onChange={(event) => { setAnswers((current) => ({ ...current, [question.id]: event.target.value })); setResultRevealed(false); }}><option value="" disabled>Choose an answer</option>{question.options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>; })}</div>
```

- [ ] **Step 6: Add CSS for the resolved row**

Append to `app/globals.css`:

```css
.scholarship-check-resolved{align-items:baseline;background:var(--qc-91);border:1px solid var(--qc-114);border-radius:8px;display:flex;flex-wrap:wrap;gap:6px;padding:10px 12px}
.scholarship-check-resolved-question{color:var(--qc-113);flex:1 1 100%;font-size:12px;font-weight:700}
.scholarship-check-resolved-answer{color:var(--qc-93);font-size:12px;font-weight:600}
.scholarship-check-resolved-source{color:var(--qc-58);font-size:10px}
.scholarship-check-resolved-edit{background:none;border:0;color:var(--qc-32);cursor:pointer;font-size:11px;font-weight:700;margin-left:auto;padding:0;text-decoration:underline}
```

- [ ] **Step 7: Run build and lint**

Run: `npm run build`
Expected: succeeds, no type errors.

Run: `npm run lint`
Expected: same pre-existing warning count as before this task.

- [ ] **Step 8: Manual verification**

Follow the design spec's manual verification steps 1-5 (`docs/superpowers/specs/2026-09-04-eligibility-skip-known-answers-design.md`): confirm resolved questions render read-only with the right pre-filled answer and count toward the progress total; confirm "Edit" reveals an editable dropdown that then stays editable (with the chosen value) across a reload; confirm a mismatched/unset profile field still renders as a normal question; confirm catalogue's `impact`/`experience` signals never resolve; confirm `evaluate()`'s outcome for an otherwise-fully-resolved award is unchanged. This needs a live Supabase session and browser — if unavailable in your environment, note it explicitly rather than skipping silently, consistent with how prior tasks in this codebase have handled the same limitation.

- [ ] **Step 9: Commit**

```bash
git add app/scholarship-check/page.tsx app/globals.css
git commit -m "Render already-known eligibility answers as resolved, not re-asked"
```
