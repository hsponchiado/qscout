# /eligibility redesign: calm worksheet

Source: owner request (2026-10-12). Hierarchy: Award → unanswered questions → assessment → next action.

## Global Constraints

- Branch `eligibility-redesign` (based on `scholarships-redesign`). Commit locally per task. **Never push, merge, or deploy.**
- Read `CLAUDE.md` first ("Eligibility behavior", resolved-question contract, device-local answer stores, Signed-out experience). Preserve: URLs `/eligibility?kind=&id=` and `/scholarship-check` compat route; answer storage keys and the manual/derived answer split (`manualAnswers` persisted, profile defaults merged under, never written to storage); matching logic (`catalogueEligibility`, static `evaluate`, `staticProfileDefaults`, `initiallyLooksEligible`); validation semantics; return navigation to `/scholarships` (keep its URL list state / `?award=`).
- Reuse: `RequirementGroups` (app/components/RequirementGroups.tsx), `HowToApply` (app/components/HowToApply.tsx), `howToApply`/`applicationType`/`applicationTypeLabel`/`routeContext` (app/lib/application-guide.ts), `awardFacts`/`amountLabel` (app/lib/award-facts.ts), `catalogueApplicationChecklist`.
- Never invent definitions, requirements, or application routes; explanations next to questions come only from published award text or verified facts already in the codebase.
- Visual: predominantly charcoal background with a faint brand gradient near the top (drop the full Aurora shader on this page or reduce it to a faint top wash); no giant rounded outer card; hierarchy via type/spacing/dividers; Source Serif 4 for the award title (use the existing serif setup — check how Source Serif 4 is loaded in the repo), DM Sans for questions/controls; purple only for primary actions and selected controls; no decorative sparkles; light theme equally readable (use existing `--qc-*` tokens).
- Accessibility: semantic headings, fieldset/legend per question, native radios with visible focus/selected/disabled states not colour-only, ≥44px targets, keyboard navigation, live announcements for assessment and save state, reduced motion respected.
- Verify before DONE: `npx tsc --noEmit -p .`, `npm run lint` (7 pre-existing warnings; no new), `npx tsx scripts/check-eligibility-model.mts`, `check-eligibility-defaults`, `check-application-guide`, `check-award-facts`, `git diff --check`. A dev server runs on :3000 — never `npm run build`. Update CLAUDE.md where documented behaviour changes.

## Tasks

### Task 1: Structure, header, and visual simplification
Files: `app/scholarship-check/page.tsx` (split into small components if it helps, e.g. `app/scholarship-check/*.tsx`), CSS (move eligibility styles into `app/scholarship-check/eligibility.module.css` if cleaner; delete superseded `.scholarship-check-*` rules from globals only when unused).
1. Header: "← Back to scholarships" (returns to the list, preserving `/scholarships` state when possible: use `history.back()` when the referrer is /scholarships, else a link), award name as the h1 (Source Serif 4, wraps on mobile), a context line "Eligibility check · <application type wording>" derived from `applicationType`/`howToApply` (e.g. "No separate application" only when the type is automatic; "Application required"; "Nomination required"; "Check the official page for how to apply"), a concise description (first published summary sentence) with the full text in a "Full award details" disclosure. Remove "Could this funding fit?", the uppercase eyebrow, and header/footer save explanations.
2. Layout: desktop two columns (main ~2/3: questions → assessment → next steps; aside ~1/3: award facts (amount, deadline status via awardFacts), "From your profile" placeholder slot for Task 2, official source link). Comfortable max width (~1100px). Mobile: title + essential facts, then questions immediately; aside content moves below into labelled `<details>` sections. No horizontal scroll; nothing fixed covers content.
3. Visual: charcoal background + faint top gradient; remove the large rounded container; subtle dividers; no sparkles; light theme tokens.
Keep current question/answer controls and result rendering functional (Task 2/3 replace them).

### Task 2: Answer controls, evidence, progress, profile answers
1. Questions with ≤5 options render as a fieldset with a legend and native radio inputs styled as clear choices (selected state shows a check/filled indicator + text, not colour only); longer option lists keep a `<select>`. Placeholder/empty sentinel unchanged; "I'm not sure" is an explicit answer.
2. Per question: optional concise explanation only from published/verified data (e.g. for program questions, the award's published program wording); evidence in a "Why we ask" `<details>` beside the question (short excerpt summary, full sentence on expand). No long paragraphs by default.
3. Progress line computed from actual sources: "N answers from your profile · M questions remaining" (and "All questions answered" when 0 remain); never claim profile answers that don't exist (guests / no profile → no profile count). Remove the old "x/y answered" + separate "answered from your profile" note.
4. "From your profile" `<details>` (aside on desktop, section on mobile) listing the exact profile-derived answers used (question label → answer label), with an "Edit in Settings" link that returns to this page (`/settings?next=<current eligibility URL>` if Settings supports a return param; if not, add minimal safe return support using the existing `safeNext` helper in app/lib/post-auth.ts) — answers typed on this page are already persisted, so nothing is lost.
5. One quiet save indicator near the form ("Saved on this device" after a change; accessible via role=status, polite), plus a short accessible note that answers stay on this device while profile/saved awards sync to the account.

### Task 3: Assessment states and next steps
1. Before assessment: questions + progress + one primary "Review eligibility" button. Remove the purple instruction banner. Missing answers: inline message on each unanswered required question + a summary near the button; focus the first missing question.
2. After assessment: one result region (role=status/aria-live on change) with the assessment (Likely eligible / Needs review / Doesn't look eligible — keep existing distinctions), "Supported by your answers" (confirmed requirements), "Still open" (unanswered/unknown/cannot-assess) and "Not met" (unmet) lists from the existing model (`RequirementGroups` or its data), and one next action. Never imply eligibility guarantees an award. "Review my answers" returns focus to the questions. Changing any answer after assessment marks the result as out of date ("Your answers changed — review eligibility again") or re-evaluates live with an announcement; pick one and make it obvious.
3. Next steps by application type (single home for application info, one main official-source link on the page):
   - automatic: say no separate application is needed only when the award's own type is automatic per `applicationType`; explain the published consideration process if present; list conditions still to confirm; no "Apply" button.
   - application: existing HowToApply (destination, steps, documents/checklist).
   - nomination: explain the nomination route from published text.
   - unknown: "Check the official page for how to apply."
   Remove duplicate "No application needed" statements and duplicate source buttons.
4. Static awards (11): same structure; their requirements list shows without per-requirement statuses where the model doesn't provide them.

## Verification (controller)
Single-question automatic award; multi-requirement catalogue award; profile-resolved answers; guest/no profile; "I'm not sure"; unmet mandatory; editing after a result; long titles/evidence; 1280px + 390px; light/dark; keyboard; reload persistence.
