# Per-award application materials checklist

## Problem

Today, once QScout tells a student they're a likely match for a live catalogue award, the only next step is a generic raw-text dump ("Requirements shown in QScout," every sentence of the award's published description) and a link out to Queen's. There's no structured answer to "what do I actually need to prepare" — transcript, reference letters, an essay, a form — the exact gap the product's non-official-endpoint problem centers on. This is the first of several planned "help more than just linking out" features (see `docs/superpowers/specs/` for the broader brainstorm); it's scoped to ship completely on its own before any follow-up feature starts.

## Scope

**In scope:**
- A new, deterministic (no LLM), evidence-quoted extraction of "application material" mentions from a live catalogue award's real published text — e.g. transcript, reference letters, personal statement/essay, resume/CV, proof of enrolment, the SOLUS Financial Aid & Awards Profile, faculty/department nomination, portfolio, a separate application form, interview.
- Rendering that list as a new "What you'll need to apply" section on `/eligibility` (`app/scholarship-check/page.tsx`), shown once a result is revealed, only for `match`/`review` outcomes (not `not-eligible`), only for catalogue awards.
- An honest empty state when no recognized material is mentioned in the award's text — never invents a generic checklist.
- A new offline self-check script, matching the existing `scripts/check-catalogue-*.mts` convention.

**Out of scope (explicitly, per this round's decisions):**
- The 6 static scholarships — they already have hand-curated (if eligibility-phrased, not materials-phrased) `requirements` arrays; revisiting those is a separate future decision, not bundled into this one.
- Any preview/surface of this checklist on the `/scholarships` catalogue browsing page — `/eligibility` only for v1.
- Any LLM-based extraction — deterministic keyword rules only, matching this codebase's established "prefer deterministic, inspectable matching rules over opaque scoring" principle and its "never invent a requirement" rule.
- Any action beyond displaying the list (no reminders, no document upload, no linked help content for individual items) — those are separate ideas from the same brainstorm, not this one.
- Changing the existing eligibility checklist (`catalogueChecklist`/`catalogueQuestions` — "do you meet condition X") or the existing raw "Requirements shown in QScout" details block — both stay exactly as they are; this adds a new, distinct section rather than replacing anything.

## Design

### Data: `catalogueApplicationChecklist`

New function in `app/lib/catalogue-matching.ts`, alongside the existing `catalogueRequirementSentences`/`catalogueApplicationHint`/`signalRules`/`catalogueChecklist`:

```ts
export type ApplicationMaterial = {
  id: string;
  label: string;
  evidence: string;
};

export function catalogueApplicationChecklist(award: CatalogueAward): ApplicationMaterial[]
```

Implementation follows the exact shape of the existing `signalRules`/`catalogueQuestions` pattern: a module-level `applicationMaterialRules` array of `{ id, label, keyword: RegExp }`, each checked against `catalogueRequirementSentences(award)` (real sentences from the award's actual published `details` text, already used elsewhere in this file). A rule matches only if its `keyword` regex — word-boundary-anchored per this codebase's established convention (a bare substring match previously caused a false positive matching "black" inside "Blackburn") — matches a real sentence; the first matching sentence becomes that item's `evidence` quote. Only matched rules produce an item; nothing is invented or defaulted in.

Candidate rules (exact regexes finalized at implementation time, following this shape):

| id | label | matches on |
| --- | --- | --- |
| `transcript` | Academic transcript | "transcript(s)" |
| `reference` | Reference or recommendation letter | "reference letter(s)", "letter(s) of reference", "letter(s)/recommendation letter(s) of recommendation" |
| `statement` | Personal statement or essay | "personal statement", "statement/letter of intent", "essay", "written submission", "cover letter" |
| `resume` | Resume or CV | "resume(s)", "curriculum vitae", "CV" |
| `proof-of-enrollment` | Proof of enrolment or registration | "proof of enrolment/enrollment/registration", "confirmation of enrolment" |
| `financial-aid-profile` | SOLUS Financial Aid & Awards Profile | "Financial Aid and Awards Profile", "SOLUS" |
| `nomination` | Faculty or department nomination | "nominate/nomination(s)" |
| `portfolio` | Portfolio or work samples | "portfolio" |
| `separate-application` | Separate application form | "separate application", "application form" |
| `interview` | Interview | "interview" |

### UI: `/eligibility` (`app/scholarship-check/page.tsx`)

New section inserted immediately after the existing result block (`{resultRevealed && <div className="scholarship-check-result ...">}`) and before the existing `.scholarship-check-requirements` raw-text `<details>`:

```tsx
{resultRevealed && award.kind === "catalogue" && evaluation.status !== "not-eligible" && (
  <div className="scholarship-check-materials">
    <h3>What you'll need to apply</h3>
    {materials.length > 0
      ? <ul>{materials.map((item) => <li key={item.id}><b>{item.label}</b><small>Published wording: "{item.evidence}"</small></li>)}</ul>
      : <p>This award's published page doesn't specify supporting materials beyond the application itself — check the official page for full instructions.</p>}
  </div>
)}
```

`materials` is computed via `useMemo` from `catalogueApplicationChecklist(catalogueAward)`, alongside the existing `award` memo in the same component. Styling matches the existing card-section visual language (heading weight/size matching `.scholarship-check-result strong`, list style matching `.scholarship-check-requirements ul`) — exact CSS finalized at implementation time following those existing rules as the pattern to copy, not invent a new visual style.

### Testing

`scripts/check-catalogue-application-checklist.mts`, following the exact self-check pattern already used by `scripts/check-catalogue-question-relevance.mts` and `scripts/check-catalogue-checklist.mts` (a `CatalogueAward`-constructing helper, a `check(name, condition)` assertion helper, run via plain `node` since this file's only cross-module import from `catalogue-matching.ts` is the same kind of import those existing scripts already use without needing `npx tsx` — confirm this at implementation time rather than assuming, per this session's own established lesson that real vs. type-only imports determine whether plain `node` works). Assertions to include: each rule fires correctly on text that actually contains its keyword, does not fire on unrelated text, is word-boundary-anchored (no substring false positive), an award with zero recognized materials returns an empty array (not a fabricated default), and an award mentioning multiple materials returns multiple correctly-ordered items.

## Edge cases

- **An award mentions a material only in a sentence that ultimately doesn't apply to the reader** (e.g., describes an alternate application route): out of scope for this deterministic pass — same accepted limitation already documented for `signalRules` (matched sentences aren't semantically verified beyond keyword presence, fixed reactively as real false positives surface, per this codebase's established pattern for this entire class of extraction).
- **Zero live catalogue awards mention any recognized material** (unlikely, but possible if Queen's page wording changes): the honest empty-state message renders for every award — never crashes, never fabricates a generic checklist.
- **A `review` (not `match`) result**: still shows the checklist — knowing what to prepare is useful even if eligibility isn't fully confirmed yet, since a student may want to start gathering documents while they resolve the remaining uncertainty.

## Good next steps after this ships

Per the user's explicit sequencing request, no other "help more than linking out" idea (deadline `.ics` export, application-writing assistance, progress dashboard, etc.) starts until this one is fully built, reviewed, and merged.
