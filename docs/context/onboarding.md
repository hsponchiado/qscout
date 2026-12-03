# Onboarding

The current onboarding is scholarship-focused and has five stages:

1. Name, Queen's program, and year.
2. Study stage and academic standing.
3. Financial need and residency.
4. Optional eligibility groups (multi-select — students may select more than one; both onboarding and Settings use a shared toggle-membership pattern, not single-select replacement).
5. Scholarship preferences and preferred funding amount.

Do not restore broad career interests or general skills questions. Every onboarding field should improve scholarship filtering, ranking, or eligibility checking. Settings should mirror these answers so students can update them later.

Visually, onboarding follows a resumax.ai-inspired layout (`app/components/Onboarding.tsx`, `app/components/Onboarding.module.css`): a full-width top bar (back arrow + logo + continuous fill progress bar + `STEP N/5` counter) instead of a dot-segment indicator, and full-width single/multi-select row buttons with a right-aligned checkmark instead of most `<select>` dropdowns — `program` stays a native `<select>` (too many options for rows) and `name` stays a text input. The `SingleSelectRows` helper in `Onboarding.tsx` renders the single-select fields (year, study stage, academic standing, financial need, residency, funding amount); the two multi-select fields (eligibility groups, funding routes) keep their own toggle-based rendering but share the same `.rowList`/`.row` CSS. The page itself has no bounding card — `.page`'s background (the same near-opaque `--qc-78` tone the previous card used) now covers the full viewport, and the question content sits in a borderless, centered `.content` column directly on that background plus the animated `grainient`; this was a deliberate choice over matching resumax's flat black canvas, since `--qc-78` is already near-opaque in both themes and a truly transparent scrim would fail contrast against the grainient's blob colors, which are the full saturated Queen's tricolor in light mode.
