# Eligibility groups multi-select and identity-signal matching design

## Problem

The "Eligibility groups" onboarding/settings selector (Indigenous student, Black or racialized student, First-generation university student, Student with a disability, Varsity athlete, Student with dependants) looks like a set of independent toggle chips but behaves as single-select: clicking any chip replaces the entire selection with just that one group.

```tsx
onClick={() => update("eligibilityGroups", profile.eligibilityGroups?.includes(group) ? [] : [group])}
```

A student who belongs to more than one listed group can only ever have one recorded — and because there's no visual warning that picking a second option silently discards the first, a stray click (while exploring the app, or genuinely trying to select a second group) becomes a firm, easy-to-miss stored answer. This was traced directly from a real account showing "Varsity athlete" selected that the student didn't recall deliberately choosing.

Separately, this data is barely used: of the 7 catalogue-matching signal rules and the 6 static scholarships, only two static scholarships (`commitment-bursary`, `athletic-awards`) read `eligibilityGroups` at all. The live catalogue itself never gets to use this self-disclosed data to help surface relevant awards.

## Scope

**In scope:**
- Fix the click handler in both `app/components/Onboarding.tsx` and `app/settings/page.tsx` so multiple groups can be independently selected and deselected.
- Add a new `identity` signal to `app/lib/catalogue-matching.ts`'s `signalRules`, so catalogue awards with published Indigenous, Black/racialized, or first-generation eligibility language can generate a question and checklist item, grounded in real catalogue text (verified by scanning the full live catalogue — see Design below).
- Add disability and dependant-status keyword alternatives to the same regex for forward coverage, explicitly documented as unverified against real catalogue text today (the current catalogue has zero awards mentioning either).

**Out of scope:**
- A catalogue-side signal for "Varsity athlete." The live catalogue currently has zero awards using athletic/varsity eligibility language; the one real case (the static "Athletic Scholarships and Bursaries" scholarship) is already wired to this data.
- Any change to the "Prefer not to say" / opt-out framing. The selector is already fully optional (leaving every chip unchecked is a valid, unpenalized state) — this feature doesn't add a new privacy affordance, it fixes a data-loss bug in the existing optional one.
- Any change to `findQuickWins`, the checklist UI, or the match-score calculation's structure. The new signal flows through the exact same existing pipeline as the 7 current signals.
- Splitting the single generic "identity" question into per-category questions. The award's own evidence sentence already names the specific group(s) it targets, the same way the existing `residency` signal's evidence sentence does — a single question with that sentence as evidence is accurate without further splitting.

## Design

### UI fix

Both `Onboarding.tsx` (`app/components/Onboarding.tsx`, in the eligibility-groups `.map()`) and `app/settings/page.tsx` (identical duplicated logic) change from replace-whole-array to toggle-membership:

```tsx
onClick={() => update("eligibilityGroups", profile.eligibilityGroups?.includes(group) ? profile.eligibilityGroups.filter((g) => g !== group) : [...(profile.eligibilityGroups ?? []), group])}
```

No other change to the surrounding chip styling/rendering — the existing `.includes(group)` check for the `selected` class and checkmark already works correctly for a real array of any length; only the click handler was ever single-select.

### New `identity` catalogue signal

A full scan of the live catalogue (155 awards) found real eligibility wording for 3 of the 6 categories, with no false-positive traps (unlike the earlier `year`/`academic` signal bug — every match was a genuine restriction on the applicant, never a donor's name or an unrelated program name):

- **Indigenous** (5 awards), e.g. *"students who self-identify as Indigenous, Black Canadians or Visible Minority/Racialized students"*; *"Indigenous students entering first year in any faculty"*.
- **Black/racialized** (4 awards), e.g. *"Black Canadian students"*; *"black students entering the first year"*.
- **First-generation** (1 award): *"students who are the first generation in their families to attend a post-secondary institution"*.
- **Disability, dependants**: 0 awards currently. Keyword alternatives are still added for forward coverage but are unverified against real text — flagged in Known Limitations, not blocking.

New `SignalRule`:

```ts
{
  signal: "identity",
  label: "Do you identify with the underserved or underrepresented group described in this award?",
  keyword: /indigenous|black canadian|black student|racialized|visible minority|first[\s-]generation|\bdisabilit(?:y|ies)\b|\bdependants?\b/i,
},
```

### Resolution logic

A new `identityMatches(evidence: string, eligibilityGroups: string[] | undefined): "met" | "flagged" | "unknown"` helper (in `app/lib/catalogue-matching.ts`, called from `resolveSignal` the same way `resolveResidency` already is):

- Checks the evidence sentence against each category's own keyword pattern (the same alternatives as the signal's `keyword`, but evaluated individually so a multi-category sentence like the Jesse V. Deslauriers example above can match on any of the categories it names).
- For each category present in the evidence, checks whether the student's `eligibilityGroups` includes the corresponding profile option (`"Indigenous student"`, `"Black or racialized student"`, `"First-generation university student"`, `"Student with a disability"`, `"Student with dependants"`).
- If any named category is present in the student's selections → `"met"`.
- If the student has selected at least one group, but none of the ones named in this award's evidence → `"flagged"` (worth a second look — the sensitive/self-disclosed nature of this data means QScout should never claim the student definitely doesn't belong to a group they didn't explicitly rule out, only note the mismatch as something to confirm).
- If the student hasn't selected any eligibility group at all → `"unknown"`.

This signal alone never produces `"not-eligible"` — the same pattern already used for `residency` — so a mismatched or unanswered identity signal only ever nudges an award toward "Needs review," never a silent hard rejection.

## Edge cases

- **Multi-category evidence sentence**: resolves `"met"` if the student matches *any* of the categories the sentence names, not just the first one detected.
- **Empty selection after the UI fix**: identical to today — no eligibility groups selected means every identity-signal check resolves `"unknown"`, same as before this feature.
- **Static scholarships** (`commitment-bursary`'s "group" question, `athletic-awards`' "varsity" question): already correctly read `eligibilityGroups` as of the earlier dead-code fix this session — this feature's array-length change (single value → potentially multiple) doesn't require touching their existing `.includes(...)`-based logic, since that already works correctly regardless of how many groups are selected.

## Testing / verification

Follows this repo's existing convention (assert-based `scripts/check-*.mts`, no test framework):
- `scripts/check-catalogue-question-relevance.mts` gains regression cases built from the real quoted catalogue sentences above (Indigenous, Black/racialized, first-generation), confirming the `identity` question is generated with the exact evidence sentence quoted.
- `scripts/check-catalogue-checklist.mts` gains cases for `identityMatches`: a selected-group match resolving `"met"`, a selected-but-different-group resolving `"flagged"`, and no selection resolving `"unknown"`, plus the multi-category-sentence case.
- No automated coverage for the `Onboarding.tsx`/`settings/page.tsx` click-handler fix itself — matches this project's existing convention for UI-only changes. Manual verification: select two or more eligibility groups in Settings, save, reload, and confirm both remain checked (not just the most recent one).
