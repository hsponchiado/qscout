# Add need-based/identity-specific static awards

## Problem

QScout's static featured list (`app/lib/scholarships-data.ts`) currently has 6 hand-curated Queen's-specific awards. There's real, well-known, need-based/identity-specific funding available to Queen's students beyond Queen's own catalogue — provincial and national bursaries administered through OSAP or national foundations. Adding a few of the best-fitting ones gives students funding routes QScout currently has no way to surface.

## Research and evaluation

A wider search turned up several real candidates (Schulich Leader Scholarships, TD Scholarships for Community Leadership, Loran Award, OSAP itself, Ontario Indigenous Student Bursary, Ontario First Generation Bursary, Bill 7 Award, TELUS Student Bursaries, WeRPN educational bursaries, Canadian Nurses Foundation bursaries, Engineers Canada scholarships). Each was evaluated against seven questions before inclusion:

1. **Provenance** — stable, official source with concrete eligibility/amount/deadline text?
2. **Signal fit** — does eligibility map onto a signal QScout already collects, without inventing new sensitive-data collection?
3. **Applicability** — reachable by a *currently-enrolled* Queen's student, QScout's actual audience?
4. **Determinism** — concrete enough for rule-based matching, not vague marketing language?
5. **Deadline stability** — recurring, predictable cycle?
6. **Value-add** — would a student likely miss this without QScout?
7. **Maintenance cost** — how much yearly hand-verification does this demand relative to its value?

This eliminated Schulich Leader, TD Community Leadership, and Loran Award — all three are **entrance scholarships for incoming high-schoolers who haven't started university yet**, not QScout's enrolled-student audience (Onboarding's year/stage options top out at "Fourth year+" and "Entering first-year," never "not yet in university"). Including them would violate product principle 1 (never imply eligibility that doesn't hold). OSAP itself was excluded as a discrete award — it's the umbrella application the bursaries below ride on, not a separate matchable thing.

WeRPN educational bursaries were also eliminated after checking Queen's actual onboarding program list (`app/lib/scholarship-profile.ts`'s `programs`, an Arts & Science-only list) — WeRPN funds *Registered Practical Nurse* (RPN) diploma students, a college credential distinct from Queen's Bachelor of Nursing Science (BNSc, an RN-track degree). No Queen's student holds the RPN credential WeRPN targets. Replaced with Canadian Nurses Foundation (CNF) bursaries, whose explicit scope includes Baccalaureate nursing students — a genuine match for Queen's BNSc students, confirmed via CNF's own eligibility text ("enrolled in nursing program in Canada (RN, IEN, NP, LPN, RPN)").

## Scope

**In scope — 5 new static awards**, each following the existing `ScholarshipDefinition` shape exactly (self-contained `requirements`, `questions`, `evaluate` — no changes to the live-catalogue matching engine in `app/lib/catalogue-matching.ts`):

1. Ontario Indigenous Student Bursary
2. Ontario First Generation Bursary
3. Bill 7 Award
4. TELUS Student Bursaries
5. Canadian Nurses Foundation Bursaries

**One new eligibility-group option**: `"2SLGBTQ+ student"` added to `eligibilityGroups` in `app/lib/scholarship-profile.ts`, needed for the Bill 7 Award to be matchable. Shown in both Onboarding and Settings exactly like the existing 6 options, inside the same `ph-no-capture`-protected container (so it inherits the PostHog-autocapture exclusion automatically, no separate privacy work needed).

**Out of scope, explicitly:** Schulich Leader, TD Community Leadership, Loran Award, WeRPN, and OSAP-as-a-discrete-award — all excluded per the evaluation above. Also out of scope: any change to the live catalogue scraper, `catalogue-matching.ts`'s `signalRules`, or the application-materials checklist — these 5 are purely new entries in the static list and its supporting `deriveStaticAnswers` map.

## Design

### `app/lib/scholarship-profile.ts`

Add `"2SLGBTQ+ student"` to the `eligibilityGroups` array (currently 6 entries, becomes 7). No other change to this file.

### `app/lib/scholarships-data.ts`

Five new entries appended to the `scholarships` array, each following the exact existing pattern (see `general-bursary` or `commitment-bursary` for reference): a `yesNoUnsure`-style question set (reusing the existing `yesNoUnsure` constant where applicable, plus a `yes/no/prefer-not/unsure` pattern for self-identification questions, matching `commitment-bursary`'s `group` question), and an `evaluate` function that hard-rejects on a clear "no" to a required criterion, matches when all core criteria are "yes," and otherwise asks for review — the same three-way logic every existing entry already uses.

1. **Ontario Indigenous Student Bursary** (`id: "ontario-indigenous-bursary"`) — questions: self-identification (First Nations/Métis/Inuit, yes/no/prefer-not/unsure), financial need (yesNoUnsure). Value: "$1,000 to $3,500 (set by the institution)." Requirements note the separate application beyond OSAP through the institution's financial aid office.

2. **Ontario First Generation Bursary** (`id: "ontario-first-generation-bursary"`) — questions: first-generation status (yesNoUnsure), first-entry-program status (yesNoUnsure — "not law, medicine, or graduate studies"), financial need (yesNoUnsure). Value: "$1,000 to $3,500 (set by the institution)."

3. **Bill 7 Award** (`id: "bill-7-award"`) — questions: 2SLGBTQ+ self-identification (yes/no/prefer-not/unsure), first postsecondary program (yesNoUnsure), financial need (yesNoUnsure). Value: "$4,000 one-time."

4. **TELUS Student Bursaries** (`id: "telus-student-bursary"`) — questions: currently enrolled at a recognized Canadian institution (yesNoUnsure), "critical" financial need beyond typical need-based aid (yesNoUnsure). Value: "$5,000 toward tuition." Requirements note this is open to any field of study, nationally.

5. **Canadian Nurses Foundation Bursaries** (`id: "cnf-nursing-bursary"`) — questions: enrolled in a nursing program (BNSc/RN track) (yesNoUnsure), citizenship/residency (canadian/permanent-resident/other/unsure, matching the existing `residency`-style option set used elsewhere), program progress — at least 4 courses completed and 2+ semesters remaining (yesNoUnsure), financial need (yesNoUnsure). Value: "Varies by award (CNF distributes over $400,000 annually across all its scholarships and bursaries)." Application text notes one CNF application considers a student for every award they qualify for.

Every `evaluate` function follows this repo's existing three-outcome shape: `not-eligible` when a hard-required answer is "no," `match` when every core criterion is satisfied, `review` otherwise (including "prefer not to say" on a self-identification question, and "unsure" answers generally) — consistent with how `commitment-bursary` already treats its own self-identification question.

### `app/scholarships/page.tsx`

`deriveStaticAnswers()` gets one new entry per award, auto-filling from the already-loaded `ScholarshipContext`:

- **Ontario Indigenous Student Bursary**: self-identification defaults to `"yes"` when `context.eligibilityGroups?.includes("Indigenous student")`, else `"unsure"`; need from `context.financialNeed`.
- **Ontario First Generation Bursary**: first-generation status from `context.eligibilityGroups?.includes("First-generation university student")`; need from `context.financialNeed`; first-entry-program status left `"unsure"` (no reliable signal — a returning grad student would be "no," but QScout can't distinguish a first-entry-undergrad-in-year-3 from an entering student from `studyStage` alone without guessing).
- **Bill 7 Award**: self-identification from `context.eligibilityGroups?.includes("2SLGBTQ+ student")`; need from `context.financialNeed`; first-postsecondary-program left `"unsure"` (same reasoning).
- **TELUS Student Bursaries**: enrolled defaults to `"yes"` when `context.studyStage` is a known, currently-enrolled stage; "critical" need reuses `context.financialNeed` as the closest available signal (acknowledged as an imperfect proxy — "critical" need is a stricter bar than QScout's general need question, so this can only ever nudge toward `review`, never fabricate a `match` the student wouldn't actually have chosen for themselves; the `evaluate` function still asks the question directly rather than trusting the default alone).
- **Canadian Nurses Foundation Bursaries**: no default from `program` (Queen's onboarding's Arts & Science-only program list has no "Nursing" value — defaulting off an unrelated program like "Health Sciences" would risk a false match, which product principle 1 forbids); nursing-program and program-progress both default to `"unsure"`. Citizenship maps from `context.residency` the same way `ogs`'s existing entry already does (`canadian`/`permanent-resident` → its own values, `international` → `"other"`, else `"unsure"`).

### Testing

No new pure logic beyond what the existing static-award pattern already has (each `evaluate` function is already exercised manually via the `/eligibility` page, matching how the existing 6 static awards are verified — there's no `scripts/check-*.mts` for the static list today, and this doesn't change that). Manual verification (below) is the coverage mechanism, consistent with the existing static awards.

## Manual verification

1. Open Settings, confirm "2SLGBTQ+ student" appears as a 7th option in Eligibility groups, selectable/deselectable like the others.
2. Open `/scholarships`, confirm all 5 new awards appear in the "All routes" list with correct titles/values.
3. Set a profile with `eligibilityGroups` including "Indigenous student," open the Ontario Indigenous Student Bursary's eligibility check, confirm the self-identification question is pre-filled "Yes."
4. Repeat for "First-generation university student" → Ontario First Generation Bursary, and the new "2SLGBTQ+ student" option → Bill 7 Award.
5. Open the Canadian Nurses Foundation Bursaries eligibility check with any profile and confirm the nursing-program question starts unanswered (not defaulted), consistent with the "no reliable signal" design decision above.
6. Answer all questions on each of the 5 new awards and confirm `match`/`review`/`not-eligible` outcomes behave as designed for at least one "match" case and one "not-eligible" case per award.
7. Run `npm run build` and `npm run lint` — same pre-existing warning count, 0 new.
