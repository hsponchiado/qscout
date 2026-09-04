# Stop re-asking eligibility questions QScout already knows the answer to

## Problem

On `/eligibility`, a question QScout could already answer from the student's profile (residency, financial need, program, etc.) is still shown as an interactive dropdown the student has to look at and confirm. Student feedback: this feels repetitive and risks losing the student before they finish. Investigation found the actual cause is more specific than "the pre-fill is just visually noisy": `/eligibility` (`app/scholarship-check/page.tsx`) does not currently receive profile-derived defaults at all — its `answers` state starts from `{}` and is populated only from the student's own past answers on that same award, saved to `localStorage`/`sessionStorage` (`app/scholarship-check/page.tsx:154-157`). The profile-based auto-fill that exists for static awards (`deriveStaticAnswers()`) lives entirely inside `app/scholarships/page.tsx` and only feeds that page's own card list — it never reaches `/eligibility`. Catalogue awards have an analogous, separate profile-resolution mechanism (`catalogueChecklist()` in `app/lib/catalogue-matching.ts`) that only powers a read-only summary on `/scholarships` cards, never the `/eligibility` question flow either.

So the fix has two parts: (1) actually connect profile-derived answers into `/eligibility` for the first time, for both static and catalogue awards; (2) once connected, render a profile-derived answer as a read-only resolved line instead of a dropdown, rather than just silently pre-selecting a `<select>` option the student still has to look at.

## Scope

**In scope:**
- Move `deriveStaticAnswers()` out of `app/scholarships/page.tsx` (page-local today) into `app/lib/scholarships-data.ts` as an exported function, so `/eligibility` can use the same logic `/scholarships` already uses. `app/scholarships/page.tsx` imports it back — no behavior change on that page.
- A new exported function in `app/lib/catalogue-matching.ts`, `catalogueProfileDefaults(award, context)`, returning `{ [questionId]: "yes" }` for every signal question the profile alone confidently resolves — reusing the existing signal-resolution logic that already powers the catalogue checklist's `met`/`flagged`/`unknown` states, not new resolution logic.
- `app/scholarship-check/page.tsx`: seed each award's initial `answers` from the appropriate profile-defaults function, with the student's own saved answers still taking priority over a fresh profile default (never silently overwrite what the student already explicitly chose).
- Render a resolved question (see "Design" for the exact definition) as a read-only line with an "Edit" link, instead of a `<select>`; clicking "Edit" reveals the normal dropdown for that one question for the rest of the visit.
- A small amount of new CSS for the resolved-row style.

**Out of scope, explicitly:**
- Any change to `/scholarships`' own card list, its existing `deriveStaticAnswers` usage, or the checklist UI on catalogue cards — those already work as intended and aren't part of the complaint.
- Any change to `catalogueEvaluation`'s or a static award's `evaluate()`'s pass/fail logic — a resolved question still contributes exactly the same `"yes"`/answer value to evaluation as if the student had picked it themselves; only how it's *displayed* changes.
- Onboarding or Settings — no new profile fields, no new eligibility-group options.
- The two signals catalogue awards can never resolve from profile alone (`impact`, `experience`, per the existing `resolveSignal` switch's `default: "unknown"` case) — these keep asking as normal interactive questions, correctly, since nothing in the profile could answer them.

## Design

### What counts as "resolved"

A question is resolved (shown read-only) when, at render time:
1. Freshly recomputing the profile-only default for that question (ignoring anything the student has answered) yields a definite value — not `"unsure"`, not absent — **and**
2. The question's current value in `answers` equals that freshly-recomputed default.

Condition 2 is what makes this self-correcting without any extra persisted "was this manually touched" flag: the moment a student picks a different value than the profile would suggest, the question stops being resolved and renders as a normal dropdown from then on, automatically, on every future load — because the equality check simply stops matching. If the student picks the *same* value the profile would have suggested anyway, it's harmless for it to display as resolved again; there's no incorrect behavior in that case, just a slightly redundant but invisible no-op.

For static awards, the "profile-only default" for a question is `deriveStaticAnswers(context)[award.id]?.[question.id]`. Moving `deriveStaticAnswers` into `app/lib/scholarships-data.ts` means that file needs `ScholarshipContext`'s type from `app/lib/catalogue-matching.ts` — which already imports `AnswerValue`/`Evaluation`/`ScholarshipQuestion` *from* `scholarships-data.ts`. Use `import type { ScholarshipContext } from "./catalogue-matching"` (type-only) on the `scholarships-data.ts` side specifically to keep this a compile-time-only cycle with no runtime circular-import risk.

For catalogue awards, it's derived from the existing per-signal resolver already used by `catalogueChecklist()` (`resolveSignal(signal, context, undefined, evidence, text)` — the same function, called with no answer, which is exactly what "profile alone, ignoring any student answer" means): a value of `"met"` maps to a default answer of `"yes"`; anything else (`"flagged"` or `"unknown"`) is not a definite value, so the question is never resolved from profile alone in those cases — including when the profile output would be a mismatch or an honest "unsure." This preserves the existing "flagged" cases (residency mismatch, unset financial-need, etc.) as real interactive questions rather than silently resolving them one way or the other.

### Seeding `/eligibility`'s initial answers

In `app/scholarship-check/page.tsx`, the effect that currently does:
```ts
setAnswers(saved[award.id] ?? {});
```
becomes a merge — profile defaults first, the student's own saved answers layered on top (saved answers always win, matching the same override-priority pattern `app/scholarships/page.tsx`'s `manualStaticAnswersRef` merge already uses elsewhere in this codebase):
```ts
const profileDefaults = award.kind === "static" ? deriveStaticAnswers(context)[award.id] ?? {} : catalogueAward ? catalogueProfileDefaults(catalogueAward, context) : {};
setAnswers({ ...profileDefaults, ...(saved[award.id] ?? {}) });
```
This effect already depends on `award?.id` and `storageKey`; it needs `context` added to its dependency list too, since `context` loads asynchronously (a `sessionStorage` snapshot first, then the live profile fetch) and a re-run is needed once the real profile arrives — otherwise a student who opens `/eligibility` before their profile finishes loading would get seeded from an empty context and never get a second chance at the richer defaults.

### Rendering a resolved question

Where `app/scholarship-check/page.tsx` currently renders one `<label>`/`<select>` per question (around line 205), each question gets a `resolved` check (the definition above) computed against a freshly-derived default. A small piece of new local UI state, `revealedQuestionIds: Set<string>` (via `useState`, not persisted — resets on reload, which is fine, since a resolved value showing again after reload is the correct default state), tracks which resolved questions the student has chosen to reveal as an editable dropdown this visit.

- If `resolved && !revealedQuestionIds.has(question.id)`: render a read-only row — the question's label, the resolved answer's human-readable option label, a small "From your profile" note, and an "Edit" link that adds the question's id to `revealedQuestionIds`.
- Otherwise: render the existing `<select>` exactly as today.

The `X/N answered` counter and the "Check eligibility" completeness gate are untouched — they already read from the same `answers` object, which now simply arrives pre-populated for resolved questions the same way a student's own past answer already would have.

### Testing

`deriveStaticAnswers` and `catalogueProfileDefaults` are both pure functions of `(context)` / `(award, context)` — this repo's established pattern for this kind of logic is a small `scripts/check-*.mts` self-check (see `scripts/check-catalogue-checklist.mts` for the closest precedent, since it already exercises `catalogueChecklist`'s resolvers against synthetic context/award fixtures). A new `scripts/check-eligibility-defaults.mts` asserts: a static award's question resolves to a definite default when the matching profile field is set and to `"unsure"` when it isn't; a catalogue award's signal question resolves to `"yes"` only when the signal's resolver returns `"met"`, and is absent (not `"no"`, not a guess) when it returns `"flagged"` or `"unknown"`; and the "resolved" render-time predicate itself (small enough to extract as its own pure helper for testability) correctly flips from resolved to not-resolved once a value no longer matches a freshly-recomputed default.

## Manual verification

1. As a signed-in student whose profile has `financialNeed: "yes"` and a known `residency`, open a static award's `/eligibility` page for the first time (no prior saved answers for it). Confirm the financial-need and residency questions render as resolved read-only lines, not dropdowns, and the `X/N answered` count already includes them.
2. Click "Edit" on one resolved question, change it to a different answer, save (implicitly, since answers save automatically), then reload the page. Confirm that question now renders as a normal dropdown with your chosen (non-default) value — not reverted to resolved.
3. Open a catalogue award whose published text mentions a residency requirement, with a profile residency that matches. Confirm the residency question renders resolved; open one where the profile residency doesn't match or is unset, and confirm it still renders as a normal interactive dropdown.
4. Confirm a catalogue award's `impact`/`experience`-signal questions (if the award has any) always render as normal dropdowns, never resolved, regardless of profile.
5. Confirm `evaluate()`'s match/review/not-eligible outcome for an award with only resolved questions plus one real remaining question is unchanged from today's behavior — resolved questions still count toward the same "yes" logic they always would have.
6. Run `npm run build`, `npm run lint`, and `node scripts/check-eligibility-defaults.mts` (or `npx tsx` if the file needs it — check whether its imports resolve with plain `node`, per this repo's existing convention for that distinction).
