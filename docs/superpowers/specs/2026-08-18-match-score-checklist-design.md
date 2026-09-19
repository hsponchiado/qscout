# Match score and eligibility checklist design

## Problem

Today, a catalogue award's card shows a single categorical badge (`Strong match` / `Needs review` / `Doesn't look eligible`, from `catalogueEvaluation` in `app/lib/catalogue-matching.ts`) and one line of reason text. That status only reflects the award's own per-award interactive Q&A (`/eligibility`), which starts empty — so on first view, nearly every plausible award just says "Needs review" with no differentiation, even though QScout's onboarding profile (program, year, residency, academic standing, financial need) already carries real signal about how well a student fits many of an award's published requirements. A student scanning 155 cards has no way to tell, at a glance, which "Needs review" awards are actually close fits worth opening versus long shots.

This spec adds a profile-derived match score, confidence level, and requirement checklist to each catalogue award card — computed automatically from data the student already gave QScout at onboarding, shown immediately with no extra clicks, and sharpened further if the student later answers that award's specific questions.

## Scope

**In scope:**
- A new pure function, `catalogueChecklist`, that resolves each of an award's detected requirement signals (the same `signalRules` categories that already generate the per-award questions: program, year, academic, need, residency, impact, experience) against the student's onboarding profile, into one of three states: `met`, `flagged`, or `unknown`.
- Two derived pure functions: `catalogueMatchScore` (met ÷ known, as a percentage) and `catalogueConfidence` (share of signals actually resolved vs. left unknown).
- A card UI addition: a compact "`NN% Match · <level> confidence`" summary line, expandable into the full checklist and an `Eligibility: <phrase>` line reusing the existing `catalogueEvaluation` status.
- Manual per-award answers (the existing `/eligibility` Q&A) resolving `unknown` checklist items once answered, using the same question ids `catalogueQuestions` already generates.

**Out of scope:**
- **The 7 static scholarships** (`general-bursary`, `admission-bursaries`, `commitment-bursary`, `automatic-awards`, `ogs`, and others in `app/lib/scholarships-data.ts`). They have hand-authored questions with no shared signal-detection structure; giving them the same treatment is a separate, bespoke effort per scholarship.
- **Any change to `initiallyLooksEligible` or `catalogueEvaluation`.** The existing eligibility gate and categorical status are unchanged; the checklist is purely additive detail for awards that already pass the existing gate. It never introduces a 4th "doesn't meet" state and never downgrades an award's eligibility.
- **Repurposing `catalogueRelevance`.** That function's internal heuristic score (arbitrary point weights for keyword overlap, funding-amount bucket match, etc.) is not touched or exposed. It answers "how should this be ranked," not "what fraction of real requirements does this student meet" — using it as a percentage would overstate its precision, directly against the product's "never invent a threshold" principle.
- **Tuning the confidence thresholds precisely.** 75%/40% resolved-share cutoffs (high/medium/low) are a first cut, easy to adjust later without touching any caller.
- **Any change to onboarding, the profile schema, or what QScout asks students.** This works entirely from data already collected.

## Design

### Checklist computation

New code in `app/lib/catalogue-matching.ts`, built on the existing `signalRules` array (already used by `catalogueQuestions` to generate per-award questions):

```ts
export type ChecklistItemStatus = "met" | "flagged" | "unknown";

export type ChecklistItem = {
  signal: string;    // "program" | "year" | "academic" | "impact" | "need" | "residency" | "experience"
  label: string;     // declarative checklist phrasing derived from signalRules' existing question label
  status: ChecklistItemStatus;
  evidence: string;  // the published sentence that triggered this signal (same sentence catalogueQuestions already surfaces)
};

export function catalogueChecklist(
  award: CatalogueAward,
  context: ScholarshipContext,
  answers: Record<string, AnswerValue> = {}
): ChecklistItem[] {
  const sentences = catalogueRequirementSentences(award);
  const items: ChecklistItem[] = [];
  for (const rule of signalRules) {
    const evidence = sentences.find((sentence) => rule.keyword.test(sentence) && !rule.exclude?.test(sentence));
    if (!evidence) continue;
    const answer = answers[`${award.id}-${rule.signal}`];
    const status = resolveSignal(rule.signal, context, answer, evidence);
    items.push({ signal: rule.signal, label: checklistLabel(rule.signal), status, evidence });
  }
  return items;
}
```

`resolveSignal` resolution order, per signal:

1. **Manual answer first**, if the student has already answered this award's specific question for this signal (same id `catalogueQuestions` generates, `${award.id}-${rule.signal}`): `"yes"` → `met`, `"unsure"` → `flagged`. (`"no"` never reaches this function — `catalogueEvaluation` already flips the whole award to `not-eligible` on any `"no"` answer, and the checklist is never rendered for `not-eligible` awards; see "Not-eligible awards" below.)
2. **Otherwise, the profile field for that signal:**

| Signal | Profile field | `met` | `flagged` | `unknown` |
|---|---|---|---|---|
| `program` | `context.program` | program's known keyword signals appear in the award text | — | `context.program` is empty |
| `year` | `context.year` | year-specific wording matches (reuses `yearLooksRelevant`'s matching) | — | `context.year` is empty |
| `residency` | `context.residency` | residency wording matches (`"canadian"`/`"permanent-resident"` ↔ "Canadian citizen or permanent resident" wording; `"international"` ↔ "international student"/"study permit" wording) | `context.residency === "unsure"`, or the reported value doesn't clearly match the detected wording | never — residency is a required onboarding field |
| `academic` | `context.academicStanding` | `"strong"` or `"good"` | `"other"` (Onboarding's "Satisfactory or not sure" bucket; self-report is coarse, never treated as a hard fail) | never |
| `need` | `context.financialNeed` | `"yes"` | `"unsure"` or `"no"` (informational only; a "no" here never excludes the award) | never |
| `impact` | *(no profile field)* | — | — | always |
| `experience` | *(no profile field)* | — | — | always |

`impact` and `experience` are always `unknown` from profile alone — QScout's onboarding collects program/year/residency/academic standing/financial need, but nothing about leadership, volunteering, community involvement, research, or portfolio specifics. Claiming otherwise would invent certainty the product doesn't have; this is also exactly where the existing per-award Q&A already asks the student directly, so answering it there is what turns `unknown` into `met`/`flagged`.

**Labels** reuse `signalRules`' existing, already-reviewed question text (e.g. `"Do you meet the citizenship or residency condition described?"`) rather than inventing new punchy short labels — QScout's profile doesn't have province-level or exact-GPA granularity, so a label implying that precision (like a mockup's "Ontario resident" or "GPA requirement met") would overclaim. `checklistLabel(signal)` looks up the matching `signalRules` entry and reuses its `label` field as-is; the checklist's icon (✓/⚠/?) is what conveys status, the label states the actual detected condition in the same evidence-grounded wording already live in the product.

### Match score and confidence

Two more pure functions, same file:

```ts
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

**Match %** = `met ÷ (met + flagged)`, i.e. `unknown` items are excluded from the denominator entirely — an award QScout can't check most of from onboarding alone shouldn't be penalized in the score itself for that gap (that's what Confidence is for). Returns `null`, not `0`, when there's nothing detectable to score against.

**Confidence** = share of signals actually resolved (`met` or `flagged`) versus left `unknown`. An award whose detected requirements are all program/year/residency/academic/need (no leadership/research wording) can reach `high` confidence regardless of score; an award whose text is mostly about community involvement or research specifics stays `low` almost regardless of score, because QScout genuinely can't check most of it from the profile. The 75%/40% cutoffs are provisional.

### Eligibility — unchanged, just relabeled for this panel

No new computation. `Eligibility` reuses the existing `catalogueEvaluation(award, context, answers).status`, given a plain-language phrase for this panel instead of the badge's short label:

```ts
function eligibilityPhrase(status: EvaluationStatus) {
  if (status === "match") return "You appear eligible";
  return "Possibly eligible — needs more information"; // status is "review"; "not-eligible" awards never render this panel
}
```

The existing top-right badge (`.scholarship-status`, the `Strong match`/`Needs review` pill) is untouched — same computation, same visual, same place. This panel adds detail; it doesn't replace anything.

### Card UI

In `CatalogueCard` (`app/scholarships/page.tsx`):

```tsx
const checklist = likelyEligible ? catalogueChecklist(award, context, answers) : [];
const matchScore = catalogueMatchScore(checklist);
const confidence = catalogueConfidence(checklist);
```

Below the existing `.scholarship-match-reason` line, only rendered when there's a score:

```tsx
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
```

Follows the exact collapsed-`<summary>`-expands-on-click pattern already used twice on this page (`.scholarship-details`, `.scholarship-check-details`), including the existing `ChevronDown`-rotates-on-open styling in `globals.css` — no new interaction pattern introduced. `Check`, `TriangleAlert`, `CircleHelp` are all part of `lucide-react` (already a dependency; `Check` is already imported in this file). Icon/text colors for met/flagged/unknown draw from the existing semantic palette in `DESIGN.md` (success green, Queen's Gold, muted grey) — no new colors.

### Integrating manual per-award answers

`catalogueChecklist` takes the same `answers` record `catalogueEvaluation` already receives, keyed by the identical `${award.id}-${signal}` ids `catalogueQuestions` already generates — no new id scheme, no separate reconciliation step. The moment a student answers a previously-`unknown` signal's question on `/eligibility` (e.g. the `impact` question), the same signal id now resolves to `met`/`flagged` instead of `unknown`, and `catalogueMatchScore`/`catalogueConfidence` recompute correctly from the same function the next time the card renders.

### Edge cases

- **Zero detected signals** (a sparse award description): `catalogueChecklist` returns `[]`, `catalogueMatchScore` returns `null`, the whole breakdown panel doesn't render — falls back to today's plain reason text only.
- **Not-eligible awards**: `catalogueChecklist` is never called, guarded by `catalogueEvaluation(award, context, answers).status !== "not-eligible"` — not by `initiallyLooksEligible`/`likelyEligible` alone. This matters because an award can become `not-eligible` two ways: the profile-only gate (`initiallyLooksEligible`), or a manual `"no"` answer to one of that award's `/eligibility` questions, which `catalogueEvaluation` also flips to `not-eligible`. Only the `evaluation.status` check covers both; guarding on `likelyEligible` alone would let a `"no"`-answered award's checklist still render. No behavior change for awards that were already excluded by the profile gate.
- **Incomplete or anonymous profile**: `program`, `year`, `studyStage`, `academicStanding`, `financialNeed`, and `residency` are all required fields in `Onboarding.tsx` before a student ever reaches `/scholarships`, so a signed-in student's context is never the empty-string default — `"unsure"` only ever means genuine self-reported uncertainty, which `flagged` already communicates honestly. Signed-out/anonymous browsing uses `emptyContext` the same way it already does today; the math degrades gracefully (mostly `unknown`/`flagged`, often a `null` score) rather than needing a special case.

## Testing / verification

Matches this repo's existing convention — no test framework installed; a new `scripts/check-catalogue-checklist.mts` in the assert-based `check-*.mts` style already used elsewhere:

- A signal whose text is detected and whose profile field matches → `met`.
- A signal whose profile field is `"unsure"` → `flagged`.
- A signal with no profile field (`impact`, `experience`) and no manual answer → `unknown`.
- A manual `"yes"` answer resolves an otherwise-`unknown` signal to `met`.
- A manual `"unsure"` answer resolves an otherwise-`unknown` signal to `flagged`.
- An award with zero detected signals → empty checklist, `catalogueMatchScore` returns `null`.
- `catalogueMatchScore` excludes `unknown` items from the denominator (e.g. 2 met + 1 flagged + 2 unknown → 2/3 ≈ 67%, not 2/5).
- `catalogueConfidence` crosses each threshold correctly (all-unknown → `low`; all-resolved → `high`).

The `not-eligible` guard (checklist never computed for those awards) is a `CatalogueCard` integration behavior, not something `catalogueChecklist` itself enforces — verified manually, added to `CLAUDE.md`'s existing manual-verification checklist:

- Open `/scholarships`, confirm a plausible award shows the compact "`NN% Match · <level> confidence`" line and it expands to the full checklist + Eligibility line.
- Confirm a `not-eligible` award shows no breakdown panel (unchanged from today).
- Confirm a sparse-description award (few or no detected signals) shows no breakdown panel rather than a misleading score.
- Answer one of an award's specific `/eligibility` questions for a signal that was previously `unknown` on the card (e.g. the `impact` question), return to `/scholarships`, and confirm that checklist item now shows `met`/`flagged` and the score/confidence updated accordingly.
- Check desktop and mobile layouts for the new expandable panel.
