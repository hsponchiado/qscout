# Match Score and Eligibility Checklist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a profile-derived match percentage, confidence level, and requirement checklist to each catalogue scholarship card, computed automatically from the student's onboarding profile with no extra clicks, and sharpened further as they answer that award's specific questions.

**Architecture:** Three new pure functions in `app/lib/catalogue-matching.ts` (`catalogueChecklist`, `catalogueMatchScore`, `catalogueConfidence`) built on the existing `signalRules` array that already generates per-award questions. `CatalogueCard` in `app/scholarships/page.tsx` calls them and renders a collapsed-by-default summary that expands into the full checklist, following the same `<details>`/`<summary>` pattern already used twice on that page.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, `lucide-react` icons (already a dependency). No new dependencies.

## Global Constraints

- Catalogue awards only — the 7 static scholarships in `app/lib/scholarships-data.ts` are untouched.
- No change to `initiallyLooksEligible` or `catalogueEvaluation` — the checklist is additive detail for awards that already pass the existing eligibility gate; it never introduces a "doesn't meet" state and never downgrades eligibility.
- `catalogueRelevance`'s internal ranking heuristic is not touched or reused as a score.
- Match % = `met ÷ (met + flagged)`, excluding `unknown` items from the denominator; returns `null` (not `0`) when there is nothing detectable to score.
- Confidence = share of signals resolved (`met` or `flagged`) vs. left `unknown`; thresholds are 75% → `high`, 40% → `medium`, else `low` (provisional, easy to retune later).
- Checklist labels reuse `signalRules`' existing question `label` text verbatim — never invent new short labels implying data precision QScout's profile doesn't have (e.g. no province-level or exact-GPA claims).
- Match this repo's existing conventions: `scripts/check-*.mts` assert-based self-checks (no test framework installed), the existing `<details>`/`<summary>` collapsed-panel pattern (`.scholarship-details`, `.scholarship-check-details`), and reuse of existing CSS custom properties for status colors (no new colors).
- Verification before each task's commit: `npm run build` and `npm run lint` must both pass clean.

Spec: `docs/superpowers/specs/2026-08-18-match-score-checklist-design.md`

Actual current profile field values (verified against `app/lib/scholarship-profile.ts`, corrected from an earlier draft of the spec):
- `context.academicStanding`: `"strong"` | `"good"` | `"other"` (no `"unsure"`/`"developing"` values exist)
- `context.financialNeed`: `"yes"` | `"no"` | `"unsure"`
- `context.residency`: `"canadian"` | `"permanent-resident"` | `"international"` | `"protected"` | `"unsure"`
- `context.year`: `"1"` | `"2"` | `"3"` | `"4"` (or `""` if unset)
- `context.program`: a key into `programSignals` (or `""` if unset)

---

### Task 1: Checklist, score, and confidence pure functions

**Files:**
- Modify: `app/lib/catalogue-matching.ts`
- Create: `scripts/check-catalogue-checklist.mts`

**Interfaces:**
- Consumes: nothing new — uses the existing `signalRules`, `catalogueText`, `catalogueRequirementSentences`, `programLooksRelevant`, `yearLooksRelevant`, `CatalogueAward`, `ScholarshipContext` already in this file.
- Produces: `export type ChecklistItemStatus = "met" | "flagged" | "unknown"`, `export type ChecklistItem = { signal: string; label: string; status: ChecklistItemStatus; evidence: string }`, `export function catalogueChecklist(award: CatalogueAward, context: ScholarshipContext, answers?: Record<string, AnswerValue>): ChecklistItem[]`, `export function catalogueMatchScore(checklist: ChecklistItem[]): number | null`, `export function catalogueConfidence(checklist: ChecklistItem[]): "high" | "medium" | "low" | null`. Task 2 imports all of these plus `ChecklistItem`.

- [ ] **Step 1: Write the failing check script**

Create `scripts/check-catalogue-checklist.mts`:

```ts
// Run with: npx tsx scripts/check-catalogue-checklist.mts
import {
  catalogueChecklist,
  catalogueMatchScore,
  catalogueConfidence,
  emptyContext,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "../app/lib/catalogue-matching.ts";

function makeAward(id: string, details: string): CatalogueAward {
  return { id, section: "Open to All Students", title: `Award ${id}`, details, sourceUrl: "https://example.com", sourceLabel: "Test source", applicationRequired: true };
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

const baseContext: ScholarshipContext = { ...emptyContext, program: "Computing", year: "3", residency: "canadian", academicStanding: "strong", financialNeed: "yes" };

// A signal whose text is detected and whose profile field matches -> met.
const residencyAward = makeAward("residency-award", "Applicants must be Canadian citizens or permanent residents currently completing an undergraduate degree.");
const residencyChecklist = catalogueChecklist(residencyAward, baseContext);
check(
  "residency signal detected and resolved to met",
  residencyChecklist.find((item) => item.signal === "residency")?.status === "met"
);

// A signal whose profile field is "unsure" -> flagged.
const unsureResidencyContext: ScholarshipContext = { ...baseContext, residency: "unsure" };
const unsureResidencyChecklist = catalogueChecklist(residencyAward, unsureResidencyContext);
check(
  "unsure residency resolves to flagged",
  unsureResidencyChecklist.find((item) => item.signal === "residency")?.status === "flagged"
);

// A signal with no profile field (impact) and no manual answer -> unknown.
const impactAward = makeAward("impact-award", "Applicants must demonstrate leadership and community involvement in their application.");
const impactChecklist = catalogueChecklist(impactAward, baseContext);
check(
  "impact signal with no profile field is unknown",
  impactChecklist.find((item) => item.signal === "impact")?.status === "unknown"
);

// A manual "yes" answer resolves an otherwise-unknown signal to met.
const yesAnswers = { "impact-award-impact": "yes" };
const impactChecklistYes = catalogueChecklist(impactAward, baseContext, yesAnswers);
check(
  "manual yes answer resolves impact to met",
  impactChecklistYes.find((item) => item.signal === "impact")?.status === "met"
);

// A manual "unsure" answer resolves an otherwise-unknown signal to flagged.
const unsureAnswers = { "impact-award-impact": "unsure" };
const impactChecklistUnsure = catalogueChecklist(impactAward, baseContext, unsureAnswers);
check(
  "manual unsure answer resolves impact to flagged",
  impactChecklistUnsure.find((item) => item.signal === "impact")?.status === "flagged"
);

// An award with zero detected signals -> empty checklist, null score.
const sparseAward = makeAward("sparse-award", "Please visit the official website for more information.");
const sparseChecklist = catalogueChecklist(sparseAward, baseContext);
check("sparse award has an empty checklist", sparseChecklist.length === 0);
check("empty checklist has a null match score", catalogueMatchScore(sparseChecklist) === null);

// catalogueMatchScore excludes unknown items from the denominator.
const mixedChecklist: ChecklistItem[] = [
  { signal: "a", label: "a", status: "met", evidence: "" },
  { signal: "b", label: "b", status: "met", evidence: "" },
  { signal: "c", label: "c", status: "flagged", evidence: "" },
  { signal: "d", label: "d", status: "unknown", evidence: "" },
  { signal: "e", label: "e", status: "unknown", evidence: "" },
];
check(
  "match score excludes unknown items from the denominator (2 met of 3 known = 67%)",
  catalogueMatchScore(mixedChecklist) === 67
);

// catalogueConfidence crosses each threshold correctly.
const allUnknownChecklist: ChecklistItem[] = [{ signal: "a", label: "a", status: "unknown", evidence: "" }];
check("an all-unknown checklist has low confidence", catalogueConfidence(allUnknownChecklist) === "low");

const allResolvedChecklist: ChecklistItem[] = [
  { signal: "a", label: "a", status: "met", evidence: "" },
  { signal: "b", label: "b", status: "flagged", evidence: "" },
];
check("an all-resolved checklist has high confidence", catalogueConfidence(allResolvedChecklist) === "high");

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 2: Run it to verify it fails**

```bash
npx tsx scripts/check-catalogue-checklist.mts
```

Expected: fails to run — `catalogueChecklist`, `catalogueMatchScore`, `catalogueConfidence`, and the `ChecklistItem` type don't exist yet in `app/lib/catalogue-matching.ts`.

- [ ] **Step 3: Implement the checklist function**

Add to `app/lib/catalogue-matching.ts`, after `catalogueQuestions` (which already defines `signalRules` and the sentence-matching pattern this reuses) and before `catalogueEvaluation`:

```ts
export type ChecklistItemStatus = "met" | "flagged" | "unknown";

export type ChecklistItem = {
  signal: string;
  label: string;
  status: ChecklistItemStatus;
  evidence: string;
};

function residencyMatches(evidence: string, residency: ScholarshipContext["residency"]): boolean {
  if (residency === "canadian" || residency === "permanent-resident") {
    return /canadian citizen|citizen of canada|canadian national|permanent resident|resident of canada/i.test(evidence);
  }
  if (residency === "international") {
    return /international student|study permit/i.test(evidence);
  }
  if (residency === "protected") {
    return /protected person/i.test(evidence);
  }
  return false;
}

function resolveResidency(context: ScholarshipContext, evidence: string): ChecklistItemStatus {
  if (!context.residency || context.residency === "unsure") return "flagged";
  return residencyMatches(evidence, context.residency) ? "met" : "flagged";
}

function resolveProgram(context: ScholarshipContext, text: string): ChecklistItemStatus {
  if (!context.program) return "unknown";
  // initiallyLooksEligible already required this to be true for the award to reach the
  // checklist at all, so this branch is defensive, not expected to ever return "flagged".
  return programLooksRelevant(text, context.program) ? "met" : "flagged";
}

function resolveYear(context: ScholarshipContext, text: string): ChecklistItemStatus {
  if (!context.year) return "unknown";
  // Same defensive note as resolveProgram: initiallyLooksEligible already checked this.
  return yearLooksRelevant(text, context.year) ? "met" : "flagged";
}

function resolveAcademic(context: ScholarshipContext): ChecklistItemStatus {
  if (context.academicStanding === "strong" || context.academicStanding === "good") return "met";
  return "flagged"; // "other" (Onboarding's "Satisfactory or not sure") or unset
}

function resolveNeed(context: ScholarshipContext): ChecklistItemStatus {
  if (context.financialNeed === "yes") return "met";
  return "flagged"; // "no" or "unsure" — informational only, never excludes the award
}

function resolveSignal(
  signal: string,
  context: ScholarshipContext,
  answer: AnswerValue | undefined,
  evidence: string,
  text: string
): ChecklistItemStatus {
  if (answer === "yes") return "met";
  if (answer === "unsure") return "flagged";
  // answer === "no" never reaches here: catalogueEvaluation already flips the whole award
  // to "not-eligible" on any "no" answer, and the checklist is never computed for those awards.
  switch (signal) {
    case "program":
      return resolveProgram(context, text);
    case "year":
      return resolveYear(context, text);
    case "residency":
      return resolveResidency(context, evidence);
    case "academic":
      return resolveAcademic(context);
    case "need":
      return resolveNeed(context);
    default:
      return "unknown"; // "impact", "experience": no profile field covers these
  }
}

function checklistLabel(signal: string): string {
  return signalRules.find((rule) => rule.signal === signal)?.label ?? signal;
}

export function catalogueChecklist(
  award: CatalogueAward,
  context: ScholarshipContext,
  answers: Record<string, AnswerValue> = {}
): ChecklistItem[] {
  const text = catalogueText(award);
  const sentences = catalogueRequirementSentences(award);
  const items: ChecklistItem[] = [];
  for (const rule of signalRules) {
    const evidence = sentences.find((sentence) => rule.keyword.test(sentence) && !rule.exclude?.test(sentence));
    if (!evidence) continue;
    const answer = answers[`${award.id}-${rule.signal}`];
    const status = resolveSignal(rule.signal, context, answer, evidence, text);
    items.push({ signal: rule.signal, label: checklistLabel(rule.signal), status, evidence });
  }
  return items;
}

export function catalogueMatchScore(checklist: ChecklistItem[]): number | null {
  const known = checklist.filter((item) => item.status !== "unknown");
  if (known.length === 0) return null;
  const met = known.filter((item) => item.status === "met").length;
  return Math.round((met / known.length) * 100);
}

export function catalogueConfidence(checklist: ChecklistItem[]): "high" | "medium" | "low" | null {
  if (checklist.length === 0) return null;
  const resolvedShare = checklist.filter((item) => item.status !== "unknown").length / checklist.length;
  if (resolvedShare >= 0.75) return "high";
  if (resolvedShare >= 0.4) return "medium";
  return "low";
}
```

`signalRules` is declared above `catalogueQuestions` in this file already (module-private, not exported) — `checklistLabel` and `catalogueChecklist` can reference it directly since they're added in the same file.

- [ ] **Step 4: Run it to verify it passes**

```bash
npx tsx scripts/check-catalogue-checklist.mts
```

Expected: 9 `PASS:` lines, then `All checks passed.`, exit code 0.

- [ ] **Step 5: Build and lint**

```bash
npm run build
npm run lint
```

Expected: both pass clean.

- [ ] **Step 6: Commit**

```bash
git add app/lib/catalogue-matching.ts scripts/check-catalogue-checklist.mts
git commit -m "Add catalogueChecklist, catalogueMatchScore, and catalogueConfidence"
```

---

### Task 2: Card UI — compact summary and expandable checklist

**Files:**
- Modify: `app/scholarships/page.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Consumes: `catalogueChecklist`, `catalogueMatchScore`, `catalogueConfidence`, `type ChecklistItem` from `app/lib/catalogue-matching.ts` (Task 1).
- Produces: no new exports — this is the leaf UI consumer.

- [ ] **Step 1: Add the new imports**

In `app/scholarships/page.tsx`, add `TriangleAlert` to the existing `lucide-react` import (line 6) — `CircleHelp` and `Check` are already imported:

```ts
import { ArrowLeft, Bookmark, Check, ChevronDown, CircleHelp, ExternalLink, Sparkles, TriangleAlert } from "lucide-react";
```

Add the three new functions and the `ChecklistItem` type to the existing `catalogue-matching` import block (lines 12-21):

```ts
import {
  catalogueChecklist,
  catalogueConfidence,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueQuestions,
  catalogueRequirementSentences,
  emptyContext,
  initiallyLooksEligible,
  recommendedAward,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "../lib/catalogue-matching";
```

- [ ] **Step 2: Add two small display helpers**

Add near the top of the file, alongside other small helpers (or directly above `CatalogueCard`):

```ts
function confidenceLabel(confidence: "high" | "medium" | "low" | null) {
  if (confidence === "high") return "High";
  if (confidence === "medium") return "Medium";
  return "Low";
}

function eligibilityPhrase(status: EvaluationStatus) {
  return status === "match" ? "You appear eligible" : "Possibly eligible — needs more information";
}
```

- [ ] **Step 3: Wire the checklist into `CatalogueCard` and render it**

`CatalogueCard`'s current body (reproduced for exact context — do not change anything above `likelyEligible`):

```tsx
function CatalogueCard({ award, context, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error" }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const requirementSentences = catalogueRequirementSentences(award);
```

Add two lines directly after `requirementSentences`:

```tsx
  const checklist: ChecklistItem[] = likelyEligible ? catalogueChecklist(award, context, answers) : [];
  const matchScore = catalogueMatchScore(checklist);
  const confidence = catalogueConfidence(checklist);
```

Then, in the returned JSX, insert the new breakdown panel directly after the existing `.scholarship-match-reason` div and before the `evaluation.status === "match"` official-link line. The card's current return statement (reproduced for exact context):

```tsx
  return <article className={`scholarship-match-card catalogue-award ${evaluation.status}`}>
    <div className="scholarship-match-card-top"><div><span className="scholarship-page-label">{award.section}</span><h3>{award.title}</h3><p>{requirementSentences.slice(0, 2).join(" ")}</p></div><div className="scholarship-match-card-actions"><button type="button" className={`scholarship-save-toggle${saved ? " saved" : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button><span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span></div></div>
    {actionHint === "signin" && <p className="scholarship-save-signin-hint">Sign in to save scholarships. <Link href="/">Sign in</Link></p>}
    {actionHint === "error" && <p className="scholarship-save-error-hint">Couldn&apos;t save that right now, try again.</p>}
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}</p>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={award.sourceUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
    {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className="scholarship-eligibility-link" href={eligibilityHref("catalogue", award.id)}>Open eligibility check</Link>}
    <details className="scholarship-details"><summary>Show all requirements in QScout <ChevronDown size={15} /></summary><p className="catalogue-full-details">{award.details}</p></details>
  </article>;
}
```

Replace the `.scholarship-match-reason` line and the two conditionals immediately after it with:

```tsx
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {matchScore !== null && (
      <details className="scholarship-match-breakdown">
        <summary>{matchScore}% Match · {confidenceLabel(confidence)} confidence <ChevronDown size={15} /></summary>
        <p className="scholarship-match-breakdown-eligibility">Eligibility: {eligibilityPhrase(evaluation.status)}</p>
        <ul className="scholarship-checklist">
          {checklist.map((item) => (
            <li key={item.signal} className={`scholarship-checklist-item ${item.status}`}>
              {item.status === "met" && <Check size={14} />}
              {item.status === "flagged" && <TriangleAlert size={14} />}
              {item.status === "unknown" && <CircleHelp size={14} />}
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </details>
    )}
    {evaluation.status === "match" && <a className="scholarship-official-link" href={award.sourceUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
    {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className="scholarship-eligibility-link" href={eligibilityHref("catalogue", award.id)}>Open eligibility check</Link>}
```

Everything else in the component (the top row, the action-hint/deadline lines above, the final `.scholarship-details` block below) is unchanged.

- [ ] **Step 4: Add the CSS**

Append to `app/globals.css` (any line — this file is one CSS rule per logical block, not organized by selector order, matching its existing style):

```css
.scholarship-match-breakdown{border-top:1px solid var(--qc-57);margin-top:12px;padding-top:10px}
.scholarship-match-breakdown summary{align-items:center;color:var(--qc-98);cursor:pointer;display:flex;font-size:11px;font-weight:700;gap:5px;list-style:none}
.scholarship-match-breakdown summary::-webkit-details-marker{display:none}
.scholarship-match-breakdown summary svg{transition:transform .2s ease}
.scholarship-match-breakdown[open] summary svg{transform:rotate(180deg)}
.scholarship-match-breakdown-eligibility{color:var(--qc-89);font-size:11px;margin:8px 0 0}
.scholarship-checklist{display:grid;gap:6px;list-style:none;margin:8px 0 0;padding:0}
.scholarship-checklist-item{align-items:flex-start;display:flex;font-size:11px;gap:6px;line-height:1.4}
.scholarship-checklist-item.met{color:var(--qc-131)}
.scholarship-checklist-item.flagged{color:var(--qc-85)}
.scholarship-checklist-item.unknown{color:var(--qc-58)}
.scholarship-checklist-item svg{flex:0 0 auto;margin-top:2px}
```

This follows the exact chevron-rotate `<details>` pattern already used by `.scholarship-details`/`.scholarship-check-details` in this file, and reuses the same CSS custom properties already assigned to `.scholarship-status.match` (`--qc-131`, green) and `.scholarship-status.review` (`--qc-85`, gold) for `met`/`flagged`, plus the same muted-grey token (`--qc-58`) already used elsewhere on this page for secondary text, for `unknown`. No new colors.

- [ ] **Step 5: Build and lint**

```bash
npm run build
npm run lint
```

Expected: both pass clean.

- [ ] **Step 6: Manual verification**

```bash
npm run dev
```

Open `http://localhost:3000/scholarships` (sign in and complete onboarding first if starting from a fresh account — this feature only shows once a profile exists). Confirm:
- A plausible catalogue award shows a compact "`NN% Match · <level> confidence`" line below its existing status badge and reason text.
- Clicking it expands to show the `Eligibility:` line and the full checklist, each item with the correct icon (check for met, triangle-alert for flagged, circle-help for unknown) and the same wording already used for that signal's question elsewhere in the app.
- A `not-eligible` award (visible under the "All routes" tab) shows no breakdown panel — unchanged from before this task.
- A sparse-description award shows no breakdown panel rather than a misleading score.
- Resize to a mobile width and confirm the panel doesn't overflow or break layout.

- [ ] **Step 7: Commit**

```bash
git add app/scholarships/page.tsx app/globals.css
git commit -m "Show a profile-derived match score and checklist on catalogue award cards"
```

---

### Task 3: Manual answers resolving unknowns, and documentation

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: the fully-wired feature from Tasks 1-2.
- Produces: nothing new — verification and documentation only. (The manual-answer resolution itself needs no new code: Task 1's `catalogueChecklist` already reads `answers[`${award.id}-${rule.signal}`]`, the same ids `catalogueQuestions` generates and `/eligibility` already writes to `catalogueAnswers` state — this task verifies that wiring end-to-end and documents it.)

- [ ] **Step 1: Add manual verification steps to `CLAUDE.md`'s existing checklist**

In the "Verification before handing off a change" section (after the last existing numbered item, before "Do not claim a feature works solely because TypeScript compiles."), add the next sequential number with:

```markdown
N. For match-score/checklist changes: open a catalogue award whose card shows an "unknown" (?) checklist item, open its eligibility check, answer that specific question, return to `/scholarships`, and confirm the checklist item now shows met/flagged and the score/confidence recalculated.
```

Read the file first to confirm the correct next number (don't assume it's still 14 — Task 6 of the prior scholarship-catalogue-persistence plan may have already added item 14).

- [ ] **Step 2: End-to-end verification**

1. As a signed-in test user with a completed profile, open `/scholarships` and find a catalogue award with at least one `unknown` checklist item (most awards mentioning leadership, volunteering, or research-specific requirements will have one).
2. Note its current match score and confidence.
3. Open that award's eligibility check (`Open eligibility check` link, shown when status is `review`), answer the question corresponding to the previously-unknown signal, and save.
4. Return to `/scholarships` and confirm: that checklist item now shows `met` or `flagged` (not `?`), and the match score/confidence line reflects the change.
5. Run `npm run build && npm run lint` one final time from a clean state to confirm the whole feature builds together with Tasks 1 and 2.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "Document match-score/checklist verification steps in CLAUDE.md"
```
