# Onboarding visual redesign (resumax-inspired)

## Purpose

Restyle QScout's onboarding (`app/components/Onboarding.tsx`, `app/components/Onboarding.module.css`) to borrow resumax.ai's onboarding visual language — a top progress bar with the wordmark beside it, a back arrow in that top bar instead of the bottom actions row, a bigger serif question heading, and full-width single-column choice rows with a right-aligned checkmark instead of wrapping pill buttons or native `<select>` dropdowns for short option lists.

This is a visual/structural restyle only. It does not change the onboarding data model, validation rules, the 4-step flow, or what fields exist.

## Explicitly out of scope

- No dark full-bleed theme. QScout keeps its warm off-white card over the animated grainient background — only resumax's *layout patterns* are adopted, not its color scheme.
- No "Skip for now" link. QScout onboarding has no skip concept (the profile is required for matching); resumax's skip link is not carried over.
- No split into one-question-per-screen. The 4-step grouping stays exactly as it is today (step 1: name/program/year, step 2: study stage/academic standing/financial need/residency, step 3: eligibility groups, step 4: funding routes/amount/effort).
- `program` stays a native `<select>` (too many options for a row list). `name` stays a text input.

## Top bar

Replaces the current `.brand` (logo + wordmark) block and `.progress` (4-segment dot bar) with one row:

`[Back arrow, icon-only]` `[QScout logo]` `[continuous fill bar]` `[STEP N/4]`

- Back arrow: reuses the existing `setDirection(-1); setStep(step - 1)` handler currently on the bottom-row Back button. Hidden (or an empty spacer, to preserve row layout) on step 1. The bottom actions row keeps only the Continue/Submit button after this move.
- Logo: reuse the existing `<Logo />` import, sized small, placed left of the bar track.
- Fill bar: single continuous bar (not 4 discrete segments), width = `step / 4` of the track. Replaces `.progress span` dot-segment markup.
- Step counter: small uppercase tracked text, `STEP {step}/4` (matching resumax's terse label style, not QScout's longer `aria-label` — that `aria-label="Onboarding step X of 4"` stays on the container for accessibility, only the visible text is replaced).

## Choice fields → stacked rows

New shared row-list pattern, one function in `Onboarding.tsx`:

```tsx
function SingleSelectRows<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T | "";
  onChange: (value: T) => void;
}) { /* renders .rowList of .row buttons, one active at a time */ }
```

Applied to the six `{value,label}` option lists currently rendered as native `<select>`s: `year` (step 1, options are inline literals — the existing `<option value="1">First year</option>` etc., not from `scholarship-profile.ts`), `studyStages`, `academicStandings`, `financialNeedOptions`, `residencyOptions` (step 2), `fundingAmounts`, `applicationEfforts` (step 4). Each becomes a `SingleSelectRows` call instead of a `<select>`.

The two existing multi-select fields (`eligibilityGroups` string list on step 3, `scholarshipTypes` string list on step 4) keep their current toggle-membership behavior (`toggle()` helper, multiple active at once) but move from the current wrapping `.choices` pill layout to the same full-width stacked `.row` visual as the new single-select rows — checkmark icon moves from the left side of the label (current pill layout) to the right side of the row (resumax's position), on both the single- and multi-select variants.

`program` (step 1) and `name` (step 1) are unchanged — still a `<select>` and a text `<input>` respectively.

## CSS

`Onboarding.module.css`:

- New `.rowList` (vertical flex, gap) and `.row` (full-width button, left-aligned label text, border, radius, padding) rules, `.row.selected` (accent border + accent-tinted background wash, using the existing `--qc-72` accent variable already used for `.choices.selected` and `.progress .done` — no new color introduced) with the checkmark right-aligned via `justify-content: space-between` or an absolutely-positioned icon.
- Remove or repurpose the now-unused `.choices`/`.choices button` pill rules once both multi-select fields are migrated to `.row`.
- `.progress` rules replaced: single track element with an inner filled bar (width set inline via `step`), instead of 4 mapped `<span>` segments.
- `.step h1` sizing nudged up slightly (bigger, bolder) to read closer to resumax's oversized serif heading, within the existing `Newsreader` serif font already in use — no new font.
- `.brand` block repositioned into the new top-bar row layout (flex row: back arrow, logo, bar track, step counter) rather than its own line above the progress dots.

## Behavior/validation — unchanged

`valid` per step, `submit`, `error` handling, and the `profile`/`set()` state shape in `Onboarding.tsx` are untouched. This is purely a template/CSS change to how existing fields render and how the existing step/back state is displayed and triggered.

## Testing

No pure-logic module is being added (the new `SingleSelectRows` helper is a presentational component with no branching logic worth a script-based self-check, consistent with this repo's pattern of only self-checking files under `app/lib/`). Verification is manual, per CLAUDE.md's existing UI-change checklist:

1. `npm run build`, `npm run lint`, `git diff --check`.
2. Walk all 4 onboarding steps with a fresh/cleared profile: confirm each converted field (year, study stage, academic standing, financial need, residency, funding amount, application effort) selects correctly via row click, confirm the two multi-select fields (eligibility groups, funding routes) still toggle independently and multiple stay selected.
3. Confirm the top-bar back arrow works identically to the old bottom Back button (goes to previous step, direction animation intact) and is absent/disabled-looking on step 1.
4. Confirm the fill bar advances by `1/4` per step and the `STEP N/4` counter matches.
5. Confirm `Continue`/`Find my scholarships` disabled state still reflects the same per-step `valid` logic as before (no regression from the field-rendering change).
6. Desktop and mobile layout check (existing `@media(max-width:560px)` rules will need equivalent adjustments for the new top bar and row list).
