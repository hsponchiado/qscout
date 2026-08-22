# Eligibility Groups Multi-Select and Identity Signal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the eligibility-groups chip selector so students can select more than one group, and add a new `identity` catalogue-matching signal so live awards with published Indigenous/Black-racialized/first-generation eligibility wording surface a question and checklist item grounded in that self-disclosed data.

**Architecture:** Two independent, unrelated-in-code changes bundled under one spec: (1) a pure UI click-handler fix in two files (`Onboarding.tsx`, `settings/page.tsx`) that changes single-select-replace to toggle-membership; (2) an 8th entry in `app/lib/catalogue-matching.ts`'s existing `signalRules` pipeline, following the exact same generate-question / resolve-checklist-item shape the 7 existing signals already use, with a new `identityMatches` resolver that reuses the existing `eligibilityGroupSignals` category-keyword map (already used by `catalogueRelevance` for scoring) rather than duplicating keyword lists.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript. No test framework — this repo's convention is hand-written assert-based scripts (`scripts/check-*.mts`, run via `npx tsx`).

## Global Constraints

- Never resolve the `identity` signal to `"not-eligible"` from the identity signal alone — mismatched or unanswered identity data only ever nudges toward "Needs review" ("flagged"/"unknown"), consistent with the existing `residency` signal and with CLAUDE.md principle #7 ("Identity ... must remain optional ... and should never be exposed publicly").
- Do not infer protected identity, disability, or similar status the student didn't explicitly select (CLAUDE.md's Matching model section) — the resolver only reads `context.eligibilityGroups`, never infers from other fields.
- The `identity` question's evidence must be the actual quoted published sentence that triggered it (CLAUDE.md principle #2), the same `helper: Published wording: "…"` pattern every existing signal already produces via `catalogueQuestions`.
- No new dependencies; no test framework — extend the existing `scripts/check-catalogue-question-relevance.mts` / `scripts/check-catalogue-checklist.mts` assert scripts, matching their existing `makeAward`/`check` helpers exactly.
- `app/lib/scholarship-profile.ts`'s `eligibilityGroups` array (`"Indigenous student"`, `"Black or racialized student"`, `"First-generation university student"`, `"Student with a disability"`, `"Varsity athlete"`, `"Student with dependants"`) is the canonical option list — do not add, rename, or reorder its entries.

---

### Task 1: Fix eligibility-groups multi-select click handlers

**Files:**
- Modify: `app/components/Onboarding.tsx:110`
- Modify: `app/settings/page.tsx:79`

**Interfaces:**
- Consumes: `profile.eligibilityGroups: string[] | undefined` (existing field, `app/lib/scholarship-profile.ts`'s `eligibilityGroups` list of valid values).
- Produces: no new interface — the surrounding `set(...)`/`update(...)` profile-update functions and the `.includes(group)`-driven `selected` class / checkmark rendering are unchanged; only the click handler's array-replacement logic changes.

Both files currently replace the *entire* `eligibilityGroups` array with a single-element array (or clear it) on every click, so selecting a second group silently discards the first. This is a pure toggle-membership fix — no new state, no new component.

- [ ] **Step 1: Fix the click handler in `Onboarding.tsx`**

In `app/components/Onboarding.tsx`, find this exact line (line 110):

```tsx
onClick={() => set("eligibilityGroups", profile.eligibilityGroups?.includes(group) ? [] : [group])}
```

Replace it with:

```tsx
onClick={() => set("eligibilityGroups", profile.eligibilityGroups?.includes(group) ? profile.eligibilityGroups.filter((g) => g !== group) : [...(profile.eligibilityGroups ?? []), group])}
```

Do not touch anything else on that line (the surrounding `<button>`, `className`, `key`, or checkmark JSX are unchanged).

- [ ] **Step 2: Fix the click handler in `settings/page.tsx`**

In `app/settings/page.tsx`, find this exact line (line 79, inside the `eligibilityGroups.map(...)`):

```tsx
onClick={() => update("eligibilityGroups", profile.eligibilityGroups?.includes(group) ? [] : [group])}
```

Replace it with:

```tsx
onClick={() => update("eligibilityGroups", profile.eligibilityGroups?.includes(group) ? profile.eligibilityGroups.filter((g) => g !== group) : [...(profile.eligibilityGroups ?? []), group])}
```

- [ ] **Step 3: Manual verification (no automated coverage for this step — matches this repo's existing convention for UI-only click-handler changes)**

Run `npm run dev`, then:

1. Go through onboarding (or a fresh account) to the eligibility-groups step. Click two different chips (e.g. "Indigenous student" and "Student with a disability"). Confirm both remain visually selected (checkmark + selected style) after clicking the second one — the first must NOT be deselected.
2. Click a selected chip again and confirm it deselects (removes only that one group, others stay selected).
3. Complete onboarding, then open `/settings`. Confirm both previously-selected groups still show as selected.
4. In `/settings`, select a third group, save, reload the page, and confirm all three persist.

- [ ] **Step 4: Commit**

```bash
git add app/components/Onboarding.tsx app/settings/page.tsx
git commit -m "fix: allow selecting multiple eligibility groups instead of replacing the selection"
```

---

### Task 2: Add the `identity` catalogue-matching signal

**Files:**
- Modify: `app/lib/catalogue-matching.ts` (add one `SignalRule` entry to the existing `signalRules` array; add `identityMatches`/`resolveIdentity`; wire into `resolveSignal`)
- Modify: `scripts/check-catalogue-question-relevance.mts` (regression cases for question generation)
- Modify: `scripts/check-catalogue-checklist.mts` (regression cases for checklist resolution)

**Interfaces:**
- Consumes: the existing `eligibilityGroupSignals: Record<string, string[]>` map already defined at `app/lib/catalogue-matching.ts:74-81` (six categories, each with lowercase keyword alternatives) — already used by `catalogueRelevance` for scoring. This task reuses it rather than duplicating a second keyword list, so the two can never drift out of sync.
- Produces: `function identityMatches(evidence: string, eligibilityGroups: string[] | undefined): ChecklistItemStatus` and `function resolveIdentity(context: ScholarshipContext, evidence: string): ChecklistItemStatus`, both exported implicitly through the existing `catalogueQuestions`/`catalogueChecklist` public functions (no new public exports needed — every existing signal follows the same pattern of module-private resolver functions).

This task deliberately reuses `eligibilityGroupSignals` for resolution instead of re-deriving category keywords from the new `SignalRule`'s own regex (which is written independently, verified against real catalogue text — see Step 3). The two keyword sets differ slightly (e.g. the existing map's "black" is broader than the SignalRule regex's "black canadian|black student", and the map's dependant keywords are "dependant"/"dependent child(ren)"/"single parent" rather than "dependants?"). This is fine and intentional: the `SignalRule.keyword` regex's only job is deciding whether to generate a question at all (and was verified against the 5 Indigenous / 4 Black-racialized / 1 first-generation real awards in the design spec); `identityMatches`'s job is categorizing an already-matched evidence sentence against the six real profile options, which the existing map already does correctly elsewhere in this file.

- [ ] **Step 1: Add failing regression tests for question generation**

In `scripts/check-catalogue-question-relevance.mts`, insert the following block immediately before the final `if (failures > 0) {` block (i.e. right after the existing `academicAbilityQuestions` check, which currently ends the file's test cases):

```ts
// New signal: real catalogue wording for Indigenous eligibility must generate
// an "identity" question, with the exact sentence quoted as evidence.
const indigenousAward = makeAward("This bursary is limited to Indigenous students entering first year in any faculty.");
const indigenousQuestions = catalogueQuestions(indigenousAward);
const indigenousIdentityQuestion = indigenousQuestions.find((q) => q.signal === "identity");
check("Indigenous eligibility wording: identity question generated", Boolean(indigenousIdentityQuestion));
check(
  "Indigenous eligibility wording: evidence quotes the Indigenous sentence",
  indigenousIdentityQuestion?.helper === `Published wording: “This bursary is limited to Indigenous students entering first year in any faculty.”`
);

// Real catalogue wording for Black/racialized eligibility must generate an
// "identity" question.
const blackRacializedAward = makeAward("This bursary supports Black Canadian students pursuing an undergraduate degree.");
const blackRacializedQuestions = catalogueQuestions(blackRacializedAward);
check("Black/racialized eligibility wording: identity question generated", blackRacializedQuestions.some((q) => q.signal === "identity"));

// Real catalogue wording for first-generation eligibility must generate an
// "identity" question.
const firstGenAward = makeAward(
  "Preference is given to students who are the first generation in their families to attend a post-secondary institution."
);
const firstGenQuestions = catalogueQuestions(firstGenAward);
check("First-generation eligibility wording: identity question generated", firstGenQuestions.some((q) => q.signal === "identity"));

// A sentence naming multiple identity categories at once must still generate
// exactly one "identity" question (the multi-category resolution happens in
// catalogueChecklist, not here — this only confirms question generation).
const multiIdentityAward = makeAward(
  "Open to students who self-identify as Indigenous, Black Canadians or Visible Minority/Racialized students."
);
const multiIdentityQuestions = catalogueQuestions(multiIdentityAward);
check(
  "Multi-category identity wording: exactly one identity question generated",
  multiIdentityQuestions.filter((q) => q.signal === "identity").length === 1
);
```

Note the `helper` string above uses curly quotes (U+201C/U+201D, `“…”`), matching `catalogueQuestions`'s actual runtime template literal (`` `Published wording: “${evidence}”` ``) and the same convention the existing `Residency award: evidence quotes the citizenship sentence` check already uses — not straight ASCII quotes.

- [ ] **Step 2: Run the script and confirm it fails**

Run: `npx tsx scripts/check-catalogue-question-relevance.mts`

Expected: `FAIL: Indigenous eligibility wording: identity question generated` and the other three new checks also print `FAIL` (no `identity` signal exists yet, so `catalogueQuestions` never returns one), and the script exits non-zero with `N check(s) failed.`

- [ ] **Step 3: Add the `identity` `SignalRule`**

In `app/lib/catalogue-matching.ts`, find the end of the `signalRules` array (the `experience` entry followed by the closing `];`):

```ts
  {
    signal: "experience",
    label: "Do you have the research, exchange, practicum, travel, submission, or portfolio item described?",
    keyword: /research|exchange|practicum|travel|field course|conference|q u b s|qubs|internship|portfolio|essay|poem|composition/i,
  },
];
```

Replace it with:

```ts
  {
    signal: "experience",
    label: "Do you have the research, exchange, practicum, travel, submission, or portfolio item described?",
    keyword: /research|exchange|practicum|travel|field course|conference|q u b s|qubs|internship|portfolio|essay|poem|composition/i,
  },
  {
    signal: "identity",
    label: "Do you identify with the underserved or underrepresented group described in this award?",
    keyword: /indigenous|black canadian|black student|racialized|visible minority|first[\s-]generation|\bdisabilit(?:y|ies)\b|\bdependants?\b/i,
  },
];
```

- [ ] **Step 4: Run the script and confirm the question-generation checks now pass**

Run: `npx tsx scripts/check-catalogue-question-relevance.mts`

Expected: all checks print `PASS`, ending with `All checks passed.`

- [ ] **Step 5: Add failing regression tests for checklist resolution**

In `scripts/check-catalogue-checklist.mts`, insert the following block immediately before the final `if (failures > 0) {` block (i.e. right after the existing `stillNeedsWorkAward` check):

```ts
// New signal: a student who selected the matching eligibility group resolves
// the identity signal to "met".
const indigenousIdentityAward = makeAward("indigenous-identity-award", "This bursary is limited to Indigenous students entering first year in any faculty.");
const metIdentityContext: ScholarshipContext = { ...baseContext, eligibilityGroups: ["Indigenous student"] };
const metIdentityChecklist = catalogueChecklist(indigenousIdentityAward, metIdentityContext);
check(
  "identity signal met when the student selected the matching group",
  metIdentityChecklist.find((item) => item.signal === "identity")?.status === "met"
);

// A student who selected a DIFFERENT eligibility group (not the one this
// award names) resolves the identity signal to "flagged", never a hard
// rejection.
const flaggedIdentityContext: ScholarshipContext = { ...baseContext, eligibilityGroups: ["Varsity athlete"] };
const flaggedIdentityChecklist = catalogueChecklist(indigenousIdentityAward, flaggedIdentityContext);
check(
  "identity signal flagged when the student selected a different group",
  flaggedIdentityChecklist.find((item) => item.signal === "identity")?.status === "flagged"
);

// A student who hasn't selected any eligibility group resolves the identity
// signal to "unknown" (never a hard rejection, never a silent match).
const unknownIdentityContext: ScholarshipContext = { ...baseContext, eligibilityGroups: [] };
const unknownIdentityChecklist = catalogueChecklist(indigenousIdentityAward, unknownIdentityContext);
check(
  "identity signal unknown when the student selected no eligibility groups",
  unknownIdentityChecklist.find((item) => item.signal === "identity")?.status === "unknown"
);

// A sentence naming multiple identity categories resolves to "met" if the
// student matches ANY of the categories it names, not just the first one.
const multiIdentityAward = makeAward(
  "multi-identity-award",
  "Open to students who self-identify as Indigenous, Black Canadians or Visible Minority/Racialized students."
);
const multiMetContext: ScholarshipContext = { ...baseContext, eligibilityGroups: ["Black or racialized student"] };
const multiMetChecklist = catalogueChecklist(multiIdentityAward, multiMetContext);
check(
  "identity signal met on a multi-category sentence when the student matches any named category",
  multiMetChecklist.find((item) => item.signal === "identity")?.status === "met"
);
```

- [ ] **Step 6: Run the script and confirm the "met" and "flagged" checks fail**

Run: `npx tsx scripts/check-catalogue-checklist.mts`

Expected: `FAIL: identity signal met when the student selected the matching group` and `FAIL: identity signal flagged when the student selected a different group` (the `resolveSignal` dispatcher's `default: return "unknown"` branch currently swallows every unhandled signal, including `identity`, to `"unknown"` — so the "unknown" and multi-category-met checks may coincidentally print `PASS` or `FAIL` at this stage; only the "met"/"flagged" failures are the ones that prove this step's tests are load-bearing).

- [ ] **Step 7: Add `identityMatches`, `resolveIdentity`, and wire the dispatcher**

In `app/lib/catalogue-matching.ts`, find:

```ts
function resolveNeed(context: ScholarshipContext): ChecklistItemStatus {
  if (context.financialNeed === "yes") return "met";
  return "flagged"; // "no" or "unsure" — informational only, never excludes the award
}

function resolveSignal(
```

Replace it with:

```ts
function resolveNeed(context: ScholarshipContext): ChecklistItemStatus {
  if (context.financialNeed === "yes") return "met";
  return "flagged"; // "no" or "unsure" — informational only, never excludes the award
}

// Reuses eligibilityGroupSignals (the same category-keyword map catalogueRelevance already
// uses for scoring) instead of re-deriving category keywords from the identity SignalRule's
// own regex, so the two never drift out of sync. Varsity athlete is excluded: it's out of
// scope for this signal (the live catalogue has zero awards with athletic eligibility
// wording; the static Athletic Scholarships award already covers that case separately).
function identityMatches(evidence: string, eligibilityGroups: string[] | undefined): ChecklistItemStatus {
  const lowerEvidence = evidence.toLowerCase();
  const namedGroups = Object.entries(eligibilityGroupSignals)
    .filter(([group]) => group !== "Varsity athlete")
    .filter(([, keywords]) => keywords.some((keyword) => lowerEvidence.includes(keyword)))
    .map(([group]) => group);

  if (!eligibilityGroups || eligibilityGroups.length === 0) return "unknown";
  return namedGroups.some((group) => eligibilityGroups.includes(group)) ? "met" : "flagged";
}

function resolveIdentity(context: ScholarshipContext, evidence: string): ChecklistItemStatus {
  return identityMatches(evidence, context.eligibilityGroups);
}

function resolveSignal(
```

Then, in the same file, find the `resolveSignal` switch statement:

```ts
    case "residency":
      return resolveResidency(context, evidence);
    case "academic":
```

Replace it with:

```ts
    case "residency":
      return resolveResidency(context, evidence);
    case "identity":
      return resolveIdentity(context, evidence);
    case "academic":
```

- [ ] **Step 8: Run both scripts and confirm everything passes**

Run:
```bash
npx tsx scripts/check-catalogue-question-relevance.mts
npx tsx scripts/check-catalogue-checklist.mts
```

Expected: both scripts print `All checks passed.` with zero failures.

- [ ] **Step 9: Full verification**

Run:
```bash
npm run build
npm run lint
git diff --check
```

Expected: clean build, no new lint errors, no whitespace errors.

- [ ] **Step 10: Commit**

```bash
git add app/lib/catalogue-matching.ts scripts/check-catalogue-question-relevance.mts scripts/check-catalogue-checklist.mts
git commit -m "feat: add identity catalogue-matching signal for eligibility-group wording"
```

---

## Final Verification

After both tasks are complete, manually re-run the full verification checklist from `CLAUDE.md`'s "Verification before handing off a change" section for a matching-logic + UI change:

1. Sign in (or sign up with a fresh account).
2. Complete onboarding, selecting two or more eligibility groups.
3. Confirm both/all remain selected (Task 1's manual check).
4. Edit the same answers in `/settings`, select an additional group, save, reload, confirm all persist.
5. Open `/scholarships`. Find or search for an award with real Indigenous/Black-racialized/first-generation eligibility wording (search terms like "Indigenous" or "first generation" in the catalogue search box). Confirm its checklist shows a "met" or "flagged" item for the identity condition depending on the profile's selected groups, and that its score/confidence reflects that.
6. Open that award's `/eligibility` page and confirm the identity question displays the actual quoted published sentence as evidence.
