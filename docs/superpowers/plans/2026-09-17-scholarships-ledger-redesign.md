# `/scholarships` Ledger Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the templated card grid on `/scholarships` with a ruled "ledger" layout — an index rail plus hairline-separated award rows — without changing a single behaviour.

**Architecture:** One new CSS module (`app/scholarships/scholarships.module.css`) owns every style for the page; `app/scholarships/page.tsx` keeps all of its existing state, effects, memos and handlers untouched and only its returned JSX (plus two small additions: a per-row `open` state and the tour step copy) is rewritten against that module. `app/globals.css` is not touched, because `/scholarship-check` still consumes several `scholarship-*` rules from it.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, CSS Modules, lucide-react icons, three.js Silk background (unchanged).

## Global Constraints

- Scope: only `app/scholarships/page.tsx` and the new `app/scholarships/scholarships.module.css`. Do not edit `app/globals.css`, `app/lib/*`, any other route, or `supabase/schema.sql`.
- Do not change any state, effect, memo, handler, or derived value in `page.tsx`. The rewrite is JSX + one `useState` per row component + the `SCHOLARSHIPS_TOUR_STEPS` strings.
- `pageSize` stays `8`.
- No new dependency, no new font, no new palette entry. Ledger Violet (`--qc-10`) stays the only interactive accent; the Queen's tricolour stays identity-only (the Silk background).
- Newsreader is display-only: titles, the page headline, and money figures. Everything functional is DM Sans. Labels are `ui-monospace, SFMono-Regular, Menlo, monospace`.
- No eyebrow/kicker label above any heading. No stat tiles. No card inside a card. No `Sparkles` icon.
- Every colour in the module is either a `var(--qc-*)` mapping or one of the two explicitly listed `--led-hover` / `--led-tint` literals. No other hard-coded hex.
- Both themes must work: dark is the default `:root`, light is `:root[data-theme="light"]`.
- All motion is disabled under `@media (prefers-reduced-motion: reduce)`.
- The full feature-parity contract is section "Feature parity contract" of `docs/superpowers/specs/2026-09-17-scholarships-ledger-redesign-design.md`. Read it before starting; all 21 items must still work.

---

## File Structure

| File | Responsibility |
| --- | --- |
| `app/scholarships/scholarships.module.css` | **New.** Every style for the redesigned page: local semantic tokens, masthead, rail, ledger rows, expand panel, pagination, empty/notice/footer states, responsive breakpoints, motion. |
| `app/scholarships/page.tsx` | **Modified.** JSX only. Imports the module as `styles`. Keeps every hook, handler and derived value exactly as-is. |

**Tasks 1 and 2 are independent and are dispatched in parallel** — they write to two different files against the fixed class-name contract below. Neither task runs `npm run build` on its own (the build only succeeds once both files exist). Task 3 is the single gate for build, lint, the design detector and the browser pass.

## Class-name contract (both tasks build against this, verbatim)

```
page topBar backLink mark masthead title lede tally tallyNum tallySep
body rail railSearch searchInput filterList filterItem filterItemActive filterCount
railNote railNoteTitle tourTrigger
notice noticeText noticeList noticeDismiss
ledger row rowMatch rowReview rowNotEligible rowGlow
rowMark rowMain rowSection rowTitle rowSummary rowReason
rowSide rowValue rowStatus rowScore rowDeadline saveToggle saveToggleOn
rowActions actionLink actionPrimary expandToggle expandToggleOpen expandPanel
checklist checklistItem met flagged unknown requirementList applyNote fullText
calendarButton hint hintError
pagination pageInfo pageButton empty emptyTitle unresolved footer editLink disclaimer
```

---

### Task 1: The ledger stylesheet

**Files:**
- Create: `app/scholarships/scholarships.module.css`

**Interfaces:**
- Consumes: nothing.
- Produces: every class in the contract above, as a CSS-module export consumed by Task 2 as `styles.<name>`. Class names are camelCase exactly as listed.

- [ ] **Step 1: Read the incumbent visual truth**

Read these before writing a line, so the new module matches the system instead of inventing one:
- `DESIGN.md` (the "Registrar's Glass Ledger" north star, the Two-Palette Rule, the Blur-First Rule, the Serif-for-Weight Rule).
- `app/theme.css` — the `--qc-*` values for `:root` and `:root[data-theme="light"]`, and the `--radius-*` tokens.
- `app/components/Onboarding.module.css` — the house style for a CSS module in this repo.

- [ ] **Step 2: Write the token block at the top of the file**

```css
.page {
  --led-ink: var(--qc-2);
  --led-muted: var(--qc-15);
  --led-surface: var(--qc-78);
  --led-hairline: var(--qc-57);
  --led-violet: var(--qc-10);
  --led-violet-soft: var(--qc-13);
  --led-gold: var(--qc-25);
  --led-green: var(--qc-63);
  --led-rose: var(--qc-30);
  --led-hover: rgba(255, 255, 255, .045);
  --led-tint: rgba(255, 255, 255, .028);

  position: relative;
  min-height: 100vh;
  margin: 0 auto;
  padding: 24px clamp(16px, 4vw, 48px) 80px;
  max-width: 1180px;
  color: var(--led-ink);
}

:global(:root[data-theme="light"]) .page {
  --led-hover: rgba(17, 51, 93, .05);
  --led-tint: rgba(17, 51, 93, .03);
}
```

Note the `:global()` wrapper — a CSS module would otherwise hash `:root[data-theme="light"]` into a local name and the light theme would silently never apply.

- [ ] **Step 3: Masthead**

- `.topBar`: flex row, `justify-content: space-between`, `align-items: center`, 32px bottom margin. `.backLink` is DM Sans 13px/500 muted with a 6px icon gap, turning `--led-ink` on hover. `.mark` holds the logo link.
- `.masthead`: max-width `680px`, 40px bottom margin.
- `.title`: Newsreader, `clamp(32px, 5vw, 48px)`, weight 600, `letter-spacing: -.02em`, `line-height: 1.04`, `text-wrap: balance`, zero margin.
- `.lede`: DM Sans 15px, `--led-muted`, `line-height: 1.55`, `max-width: 62ch`, `margin: 14px 0 0`.
- `.tally`: DM Sans 13.5px `--led-muted`, `margin-top: 18px`, `display: flex`, `flex-wrap: wrap`, `align-items: baseline`, `gap: 6px`.
- `.tallyNum`: Newsreader 22px weight 600, `--led-ink`, `font-variant-numeric: tabular-nums`, `margin-right: 2px`.
- `.tallySep`: `--led-hairline`-coloured, `margin: 0 6px`.
- `.tourTrigger`: styles the "Show me around" button that `ProductTour` renders (it is a child of `.masthead`, so style it with a descendant selector on the button — DM Sans 13px, violet, underline offset 3px).

- [ ] **Step 4: Body grid and the rail**

- `.body`: `display: grid`, `grid-template-columns: 232px minmax(0, 1fr)`, `gap: 40px`, `align-items: start`, and the single glass surface: `background: var(--led-surface)`, `backdrop-filter: blur(14px)`, `border: 1px solid var(--led-hairline)`, `border-radius: var(--radius-xl)`, `padding: 28px`, `box-shadow: 0 20px 48px rgba(0,0,0,.34)`.
- `.rail`: `position: sticky; top: 24px; align-self: start; display: flex; flex-direction: column; gap: 22px;` and `border-right: 1px solid var(--led-hairline); padding-right: 22px;`.
- `.searchInput`: full width, transparent fill, `border: 1px solid var(--led-hairline)`, `border-radius: var(--radius-sm)`, `padding: 9px 11px`, DM Sans 13px, `color: var(--led-ink)`. Placeholder uses `--led-muted`. Focus: `border-color: var(--led-violet); box-shadow: 0 0 0 3px var(--led-violet-soft); outline: none`.
- `.filterList`: `display: flex; flex-direction: column; gap: 2px;`.
- `.filterItem`: full-width `button`, transparent, no border, `display: flex; justify-content: space-between; align-items: baseline; gap: 10px;` `padding: 8px 10px 8px 12px`, `border-radius: var(--radius-sm)`, DM Sans 13.5px/500, `color: var(--led-muted)`, `text-align: left`, `cursor: pointer`, `border-left: 1px solid transparent`. Hover: `background: var(--led-hover); color: var(--led-ink)`.
- `.filterItemActive`: `color: var(--led-violet)`, `background: var(--led-violet-soft)`, `border-left-color: var(--led-violet)`, weight 600. The left rule stays 1px — never a thick coloured bar.
- `.filterCount`: mono 11px, `font-variant-numeric: tabular-nums`, `color: inherit`, `opacity: .7`.
- `.railNote`: DM Sans 11.5px `--led-muted`, `line-height: 1.5`, `padding-top: 18px`, `border-top: 1px solid var(--led-hairline)`. `.railNoteTitle`: mono 10px uppercase `.08em` tracking, `--led-ink`, `margin-bottom: 5px`.

- [ ] **Step 5: The notice (quick wins)**

`.notice`: a ruled strip, not a card — `display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px 16px;` `padding: 0 0 18px`, `border-bottom: 1px solid var(--led-hairline)`, `margin-bottom: 4px`. `.noticeText` DM Sans 13.5px `--led-ink` with the gold glyph inheriting `--led-gold`. `.noticeList` is a `details`/`summary` pair: summary DM Sans 13px violet with a rotating chevron; the `ul` is `list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 6px;` with 13px violet links. `.noticeDismiss` is a ghost button, mono 11px uppercase `--led-muted`, `margin-left: auto`.

- [ ] **Step 6: The row**

```css
.row {
  display: grid;
  grid-template-columns: 22px minmax(0, 1fr) 176px;
  gap: 16px;
  padding: 24px 4px;
  border-bottom: 1px solid var(--led-hairline);
  transition: background-color .14s ease;
}
.row:last-of-type { border-bottom: 0; }
.row:hover { background: var(--led-hover); }
.row:focus-visible { outline: 2px solid var(--led-violet); outline-offset: -2px; }
```

- `.rowMark`: `padding-top: 20px`, `line-height: 0`. `.rowMatch .rowMark { color: var(--led-green); }`, `.rowReview .rowMark { color: var(--led-gold); }`, `.rowNotEligible .rowMark { color: var(--led-muted); }`.
- `.rowMain`: `min-width: 0`.
- `.rowSection`: mono 10px, uppercase, `letter-spacing: .08em`, `color: var(--led-muted)`, `margin: 0 0 6px`.
- `.rowTitle`: Newsreader 20px/600, `letter-spacing: -.01em`, `line-height: 1.2`, `color: var(--led-ink)`, `margin: 0`.
- `.rowSummary`: DM Sans 13.5px, `line-height: 1.55`, `color: var(--led-muted)`, `max-width: 68ch`, `margin: 8px 0 0`, clamped to three lines with `display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;`.
- `.rowReason`: DM Sans 13px, `line-height: 1.5`, `margin: 10px 0 0`, `max-width: 68ch`, `color: var(--led-muted)`; no box, no background, no icon. `.rowMatch .rowReason { color: var(--led-green); }` and `.rowReview .rowReason { color: var(--led-gold); }` **only if** those hues clear 4.5:1 on the surface — verify with the detector in Task 3 and fall back to `--led-ink` for the text with the hue left on the glyph if they do not.
- `.rowSide`: `display: flex; flex-direction: column; align-items: flex-end; gap: 4px; text-align: right;`.
- `.saveToggle`: 28px square ghost button, `border-radius: var(--radius-sm)`, `color: var(--led-muted)`, `margin-bottom: 4px`; hover `background: var(--led-hover); color: var(--led-ink)`. `.saveToggleOn { color: var(--led-violet); }`.
- `.rowValue`: Newsreader 17px/600, `font-variant-numeric: tabular-nums`, `color: var(--led-ink)`, `line-height: 1.3`, `margin: 0`.
- `.rowStatus`: mono 10px uppercase `.08em`, `margin: 2px 0 0`; colour follows the row modifier the same way `.rowMark` does.
- `.rowScore`: DM Sans 12px `--led-muted`, `font-variant-numeric: tabular-nums`, `margin: 4px 0 0`.
- `.rowDeadline`: DM Sans 12px `--led-muted`, `margin: 6px 0 0`.

- [ ] **Step 7: Actions and the expand panel**

- `.rowActions`: `display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; margin-top: 14px;`.
- `.actionLink`: DM Sans 13px/500, `--led-muted`, 6px icon gap, no underline; hover `--led-ink` with a 1px underline at `text-underline-offset: 3px`. `.actionPrimary`: `color: var(--led-violet)`, hover `--led-violet` underlined.
- `.expandToggle`: ghost button, DM Sans 13px/500 `--led-muted`, 6px chevron gap, hover `--led-ink`; the chevron gets `transition: transform .2s ease`. `.expandToggleOpen svg { transform: rotate(180deg); }`.
- `.calendarButton`: same as `.actionLink` plus a `CalendarPlus` icon.
- `.expandPanel`: `display: grid; grid-template-rows: 0fr; transition: grid-template-rows .2s ease, opacity .2s ease; opacity: 0;` with `> div { overflow: hidden; min-height: 0; }`. `.expandPanel[data-open="true"] { grid-template-rows: 1fr; opacity: 1; }`. Inside: `margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--led-hairline);` — a rule, never a nested card (no border-radius, no background beyond `--led-tint`, no shadow).
- `.requirementList`: `list-style: none; margin: 0; padding: 0; display: grid; gap: 7px;` DM Sans 13px `--led-muted`; each `li` gets a `::before` en-dash in `--led-hairline` colour with `margin-right: 8px`.
- `.applyNote`: DM Sans 13px `--led-muted`, `line-height: 1.55`, `margin: 0 0 12px`, `max-width: 72ch`; its leading `<b>` is `--led-ink`.
- `.fullText`: DM Sans 12.5px `--led-muted`, `line-height: 1.6`, `max-width: 78ch`, `white-space: pre-wrap`.
- `.checklist`: `list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 6px;`. `.checklistItem`: `display: flex; gap: 8px; align-items: flex-start;` DM Sans 13px. `.met { color: var(--led-green); }` `.flagged { color: var(--led-gold); }` `.unknown { color: var(--led-muted); }` — the hue lands on the icon; the label text inside stays `--led-ink` via `.checklistItem span { color: var(--led-ink); }`.
- `.hint`: DM Sans 12.5px `--led-muted`, `margin: 10px 0 0`; its link is violet. `.hintError`: `color: var(--led-rose)`.

- [ ] **Step 8: Pagination, empty, unresolved, footer**

- `.pagination`: `display: flex; align-items: center; gap: 16px; padding-top: 22px; margin-top: 4px; border-top: 1px solid var(--led-hairline);`. `.pageInfo`: DM Sans 12.5px `--led-muted` tabular, `margin-right: auto`. `.pageButton`: DM Sans 13px, `border: 1px solid var(--led-hairline)`, `border-radius: var(--radius-sm)`, `padding: 7px 14px`, transparent fill, `color: var(--led-ink)`; hover `background: var(--led-hover)`; `:disabled { opacity: .4; cursor: not-allowed; }`.
- `.empty`: `padding: 56px 0; text-align: center; color: var(--led-muted);` `.emptyTitle`: Newsreader 20px `--led-ink`, `margin: 12px 0 6px`.
- `.unresolved`: `padding: 16px 0; border-top: 1px solid var(--led-hairline);` DM Sans 13px `--led-muted`, with its button styled like `.pageButton` at 12px.
- `.footer`: `display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; margin-top: 26px;`. `.editLink`: `.actionLink` styling in violet. `.disclaimer`: DM Sans 12px `--led-muted`, `line-height: 1.6`, `max-width: 78ch`, `margin: 26px auto 0`, centred.

- [ ] **Step 9: Browser surfaces**

```css
.page ::selection { background: var(--led-violet-soft); color: var(--led-ink); }
.page { caret-color: var(--led-violet); }
.page :focus-visible { outline: 2px solid var(--led-violet); outline-offset: 2px; border-radius: var(--radius-xs); }
```

Plus a thin themed scrollbar on the rail's mobile overflow strip: `scrollbar-width: thin; scrollbar-color: var(--led-hairline) transparent;`.

- [ ] **Step 10: Motion**

```css
.ledger > * { animation: rowEnter .26s cubic-bezier(.16, 1, .3, 1) backwards; }
.ledger > *:nth-child(1) { animation-delay: 0ms; }
.ledger > *:nth-child(2) { animation-delay: 22ms; }
/* …through :nth-child(8) at 154ms */

@keyframes rowEnter {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}
```

`.rowGlow` reproduces today's highlight: a 4s `outline`/`box-shadow` pulse in `--led-violet-soft` (match the timing of the existing `highlight-glow` rule in `app/globals.css` — read it first and keep the same duration and feel).

- [ ] **Step 11: Responsive**

- `@media (max-width: 1000px)`: `.body` becomes one column with `gap: 24px`; `.rail` loses `position: sticky`, its `border-right` and `padding-right`, and becomes `flex-direction: column` with `.filterList` switching to `flex-direction: row; overflow-x: auto; gap: 6px;` and `.filterItem` becoming a pill (`border: 1px solid var(--led-hairline); border-radius: var(--radius-pill); border-left-width: 1px; white-space: nowrap;`, active = violet border + violet tint).
- `@media (max-width: 620px)`: `.row` becomes `grid-template-columns: 20px minmax(0, 1fr)`; `.rowSide` spans column 2 (`grid-column: 2`), becomes `flex-direction: row; flex-wrap: wrap; align-items: baseline; text-align: left; gap: 4px 14px;` and is ordered after `.rowMain`; `.saveToggle` moves to `position: absolute; top: 20px; right: 0;` with `.row { position: relative; }`; `.body` padding drops to `18px`; `.title` bottom of its clamp applies.

- [ ] **Step 12: Reduced motion**

```css
@media (prefers-reduced-motion: reduce) {
  .ledger > *, .row, .expandPanel, .expandToggle svg, .rowGlow {
    animation: none !important;
    transition: none !important;
  }
  .expandPanel { transition: none; }
}
```

- [ ] **Step 13: Commit**

```bash
git add app/scholarships/scholarships.module.css
git commit -m "Add the ledger stylesheet for the /scholarships redesign"
```

---

### Task 2: The page markup

**Files:**
- Modify: `app/scholarships/page.tsx`

**Interfaces:**
- Consumes: `app/scholarships/scholarships.module.css` (Task 1) as `import styles from "./scholarships.module.css";` — every class from the contract.
- Produces: the finished page. No exported API changes; the default export stays `ScholarshipMatchesPage`.

**Ground rule:** everything from `export default function ScholarshipMatchesPage()` down to `const tourReady = ...` stays byte-identical. Only the `return` block changes, plus the two row components, the tour step strings, and the new `useState` import usage inside the row components (`useState` is already imported).

- [ ] **Step 1: Read the file end to end**

Read `app/scholarships/page.tsx` in full, then read the "Feature parity contract" in `docs/superpowers/specs/2026-09-17-scholarships-ledger-redesign-design.md`. Note that `Sparkles` is being removed from the JSX — remove it from the lucide import too, and keep `Check`, `ChevronDown`, `CircleHelp`, `TriangleAlert`, `Bookmark`, `CalendarPlus`, `ExternalLink`, `ArrowLeft`.

- [ ] **Step 2: Add the import and two shared helpers**

```tsx
import styles from "./scholarships.module.css";

function rowStatusClass(status: EvaluationStatus) {
  return status === "match" ? styles.rowMatch : status === "review" ? styles.rowReview : styles.rowNotEligible;
}

function StatusMark({ status }: { status: EvaluationStatus }) {
  return <span className={styles.rowMark} aria-hidden="true">
    {status === "match" ? <Check size={16} /> : status === "review" ? <TriangleAlert size={16} /> : <CircleHelp size={16} />}
  </span>;
}
```

- [ ] **Step 3: Update the tour step copy**

```tsx
const SCHOLARSHIPS_TOUR_STEPS: TourStep[] = [
  { target: "summary", title: "Your numbers at a glance", body: "How many strong matches you have, how many still need review, and how many funding routes QScout tracks in total." },
  { target: "tabs", title: "Filter your matches", body: "Recommended for you shows awards that fit your profile. Switch to All routes, Strong matches, Needs review, or Saved to narrow further." },
  { target: "search", title: "Search by name", body: "Looking for a specific scholarship? Search across every award in the catalogue." },
  { target: "card", title: "Reading a result", body: "Each row shows its match status, the published evidence behind it, a bookmark to keep the award in Saved, and an eligibility check for the questions that decide whether you qualify." },
];
```

- [ ] **Step 4: Rewrite `ScholarshipCard` as a ledger row**

Keep the same props and the same three derived values at the top (`evaluation`, `eligibilityQuestions`, `deadlineDate`). Add row-local open state.

```tsx
function ScholarshipCard({ scholarship, answers, saved, onToggleSave, deadlineText, actionHint, isGlowing, isFirstCard }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean; isFirstCard?: boolean }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];
  const deadlineDate = deadlineText ? resolveDeadlineDate(deadlineText) : null;
  const [open, setOpen] = useState(false);
  const panelId = `requirements-static-${scholarship.id}`;

  return <article id={`card-static-${scholarship.id}`} tabIndex={-1} data-tour-step={isFirstCard ? "card" : undefined} className={`${styles.row} ${rowStatusClass(evaluation.status)}${isGlowing ? ` ${styles.rowGlow}` : ""}`}>
    <StatusMark status={evaluation.status} />
    <div className={styles.rowMain}>
      <p className={styles.rowSection}>{scholarship.label}</p>
      <h3 className={styles.rowTitle}>{scholarship.title}</h3>
      <p className={styles.rowSummary}>{scholarship.summary}</p>
      <p className={styles.rowReason}>{evaluation.reason}</p>
      {actionHint === "signin" && <p className={styles.hint}>Sign in to save scholarships. <Link href="/">Sign in</Link></p>}
      {actionHint === "error" && <p className={`${styles.hint} ${styles.hintError}`}>Couldn&apos;t save that right now, try again.</p>}
      <div className={styles.rowActions}>
        <button type="button" className={`${styles.expandToggle}${open ? ` ${styles.expandToggleOpen}` : ""}`} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((current) => !current)}>Requirements <ChevronDown size={14} /></button>
        {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className={`${styles.actionLink} ${styles.actionPrimary}`} href={eligibilityHref("static", scholarship.id)}>Open eligibility check</Link>}
        {evaluation.status === "match" && <a className={styles.actionLink} href={scholarship.sourceUrl ?? officialScholarshipsUrl} target="_blank" rel="noreferrer">{scholarship.sourceLabel ?? "View official Queen’s scholarship page"} <ExternalLink size={13} /></a>}
        {/* deadlineText (and therefore this button) is only ever set on the Saved tab -- see the "view === \"saved\"" check where it's populated. */}
        {deadlineDate && <button type="button" className={styles.calendarButton} onClick={() => downloadDeadlineIcs({ id: savedKey("static", scholarship.id), title: scholarship.title, date: deadlineDate, sourceUrl: officialScholarshipsUrl })}><CalendarPlus size={13} />Add to calendar</button>}
      </div>
      <div id={panelId} className={styles.expandPanel} data-open={open ? "true" : "false"}>
        <div>
          <p className={styles.applyNote}><b>How to apply:</b> {scholarship.application}</p>
          <ul className={styles.requirementList}>{scholarship.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>
        </div>
      </div>
    </div>
    <div className={styles.rowSide}>
      <button type="button" className={`${styles.saveToggle}${saved ? ` ${styles.saveToggleOn}` : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button>
      <p className={styles.rowValue}>{scholarship.value}</p>
      <p className={styles.rowStatus}>{statusText(evaluation.status)}</p>
      {deadlineText && <p className={styles.rowDeadline}>Deadline: {deadlineText}</p>}
    </div>
  </article>;
}
```

- [ ] **Step 5: Rewrite `CatalogueCard` as a ledger row**

Same shape, plus the match breakdown. Keep every derived value (`likelyEligible`, `eligibilityQuestions`, `evaluation`, `requirementSentences`, `checklist`, `matchScore`, `confidence`, `deadlineDate`) exactly as it is today.

```tsx
  const [open, setOpen] = useState(false);
  const panelId = `requirements-catalogue-${award.id}`;

  return <article id={`card-catalogue-${award.id}`} tabIndex={-1} data-tour-step={isFirstCard ? "card" : undefined} className={`${styles.row} ${rowStatusClass(evaluation.status)}${isGlowing ? ` ${styles.rowGlow}` : ""}`}>
    <StatusMark status={evaluation.status} />
    <div className={styles.rowMain}>
      <p className={styles.rowSection}>{award.section}</p>
      <h3 className={styles.rowTitle}>{award.title}</h3>
      <p className={styles.rowSummary}>{requirementSentences.slice(0, 2).join(" ")}</p>
      <p className={styles.rowReason}>{evaluation.reason}</p>
      {actionHint === "signin" && <p className={styles.hint}>Sign in to save scholarships. <Link href="/">Sign in</Link></p>}
      {actionHint === "error" && <p className={`${styles.hint} ${styles.hintError}`}>Couldn&apos;t save that right now, try again.</p>}
      <div className={styles.rowActions}>
        <button type="button" className={`${styles.expandToggle}${open ? ` ${styles.expandToggleOpen}` : ""}`} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((current) => !current)}>Requirements <ChevronDown size={14} /></button>
        {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className={`${styles.actionLink} ${styles.actionPrimary}`} href={eligibilityHref("catalogue", award.id)}>Open eligibility check</Link>}
        {evaluation.status === "match" && <a className={styles.actionLink} href={award.sourceUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={13} /></a>}
        {deadlineDate && <button type="button" className={styles.calendarButton} onClick={() => downloadDeadlineIcs({ id: savedKey("catalogue", award.id), title: award.title, date: deadlineDate, sourceUrl: award.sourceUrl })}><CalendarPlus size={13} />Add to calendar</button>}
      </div>
      <div id={panelId} className={styles.expandPanel} data-open={open ? "true" : "false"}>
        <div>
          {matchScore !== null && <>
            <p className={styles.applyNote}><b>Eligibility:</b> {eligibilityPhrase(evaluation.status)}</p>
            <ul className={styles.checklist}>
              {checklist.map((item) => (
                <li key={item.signal} className={`${styles.checklistItem} ${item.status === "met" ? styles.met : item.status === "flagged" ? styles.flagged : styles.unknown}`} aria-label={`${item.status === "met" ? "Met" : item.status === "flagged" ? "Needs review" : "Unknown"}: ${item.label}`}>
                  {item.status === "met" && <Check size={14} />}
                  {item.status === "flagged" && <TriangleAlert size={14} />}
                  {item.status === "unknown" && <CircleHelp size={14} />}
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          </>}
          <p className={styles.fullText}>{award.details}</p>
        </div>
      </div>
    </div>
    <div className={styles.rowSide}>
      <button type="button" className={`${styles.saveToggle}${saved ? ` ${styles.saveToggleOn}` : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button>
      <p className={styles.rowStatus}>{statusText(evaluation.status)}</p>
      {matchScore !== null && <p className={styles.rowScore}>{matchScore}% match · {confidenceLabel(confidence)} confidence</p>}
      {deadlineText && <p className={styles.rowDeadline}>Deadline: {deadlineText}</p>}
    </div>
  </article>;
```

Note: a catalogue award has no `value` field, so `.rowValue` is simply absent on these rows — the side column starts at `.rowStatus`. Do not invent a dollar figure.

- [ ] **Step 6: Rewrite the page's returned JSX**

```tsx
  return <main className={styles.page}>
    <SilkBackground speed={5} scale={1} color="#11335D" noiseIntensity={1.5} rotation={0} />
    <div className={styles.topBar}>
      <Link className={styles.backLink} href="/"><ArrowLeft size={16} />Back to QScout</Link>
      <Link className={styles.mark} href="/" aria-label="QScout home"><Logo /></Link>
    </div>

    <header className={styles.masthead}>
      <h1 className={styles.title}>Find funding that fits</h1>
      <p className={styles.lede}>QScout asks different questions for every scholarship, then explains which requirements you meet, which need review, and what to prepare next.</p>
      <p className={styles.tally} data-tour-step="summary">
        <span><span className={styles.tallyNum}>{totalMatches}</span> strong {totalMatches === 1 ? "match" : "matches"}</span>
        <span className={styles.tallySep}>·</span>
        <span><span className={styles.tallyNum}>{totalReviews}</span> to review</span>
        <span className={styles.tallySep}>·</span>
        <span><span className={styles.tallyNum}>{totalRoutes}</span> funding routes</span>
      </p>
      <ProductTour steps={SCHOLARSHIPS_TOUR_STEPS} storageKey="qscout-tour-seen-scholarships" autoStart={!hasHighlightParam && tourReady} seenOverride={tourSeenScholarships ?? undefined} onSeenChange={() => { if (userId) { markTourSeen(userId, "scholarships"); setTourSeenScholarships(true); } }} />
    </header>

    <div className={styles.body}>
      <nav className={styles.rail} aria-label="Filter scholarships">
        <div className={styles.railSearch}>
          <input className={styles.searchInput} aria-label="Search scholarships" placeholder="Search awards" data-tour-step="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div className={styles.filterList} data-tour-step="tabs">
          {([["recommended", "Recommended for you", recommendedCount], ["all", "All routes", totalRoutes], ["matches", "Strong matches", totalMatches], ["review", "Needs review", totalReviews], ["saved", "Saved", savedKeys.size]] as const).map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={view === key} className={`${styles.filterItem}${view === key ? ` ${styles.filterItemActive}` : ""}`} onClick={() => setView(key)}>
              {label}<span className={styles.filterCount}>{count}</span>
            </button>
          ))}
        </div>
        <div className={styles.railNote}>
          <p className={styles.railNoteTitle}>Queen&apos;s scholarship catalogue</p>
          <p>{catalogueStatus === "loading" ? "Loading every listed award…" : catalogueStatus === "ready" ? `${catalogue.length} awards loaded from the published catalogue${catalogueFetchedAt ? ` · updated ${new Date(catalogueFetchedAt).toLocaleDateString()}` : ""}` : "The live catalogue is unavailable; showing the core routes."}</p>
        </div>
      </nav>

      <div>
        {userId && quickWins.length > 0 && !nudgeDismissed && <div className={styles.notice}>
          <span className={styles.noticeText}>{quickWins.length} {quickWins.length === 1 ? "award is" : "awards are"} close to being a match — open its eligibility check to find out.</span>
          <details className={styles.noticeList}><summary>Show best matches <ChevronDown size={14} /></summary><ul>{quickWins.slice(0, 5).map((award) => <li key={award.id}><Link href={eligibilityHref("catalogue", award.id)}>{award.title}</Link></li>)}</ul></details>
          <button type="button" className={styles.noticeDismiss} onClick={() => setNudgeDismissed(true)}>Dismiss</button>
        </div>}

        <div className={styles.ledger} key={`${view}-${activePage}`}>{paginatedCards.map((item, index) => {
          const deadlineText = view === "saved" ? itemDeadlineText(item) : undefined;
          return item.kind === "static"
            ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-static-${item.scholarship.id}`} isFirstCard={index === 0} />
            : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-catalogue-${item.award.id}`} isFirstCard={index === 0} />;
        })}</div>

        {orderedCards.length > 0 && pageCount > 1 && <nav className={styles.pagination} aria-label="Scholarship pages">
          <span className={styles.pageInfo}>Showing {(activePage - 1) * pageSize + 1}–{Math.min(activePage * pageSize, orderedCards.length)} of {orderedCards.length}</span>
          <button type="button" className={styles.pageButton} disabled={activePage === 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
          <button type="button" className={styles.pageButton} disabled={activePage === pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button>
        </nav>}

        {orderedCards.length === 0 && <div className={styles.empty}>
          <CircleHelp size={20} />
          <h3 className={styles.emptyTitle}>{view === "saved" ? "No saved scholarships yet" : "No routes in this view"}</h3>
          <p>{view === "saved" ? "Tap the bookmark icon on any scholarship to save it here." : "Complete more scholarship-specific questions or adjust your search."}</p>
        </div>}

        {view === "saved" && [...savedKeys].filter((key) => {
          const [kind, id] = key.split(":");
          if (kind === "static") return !scholarships.some((scholarship) => scholarship.id === id);
          return catalogueStatus === "ready" && catalogue.length > 0 && !catalogue.some((award) => award.id === id);
        }).map((key) => {
          const [kind, id] = key.split(":") as ["static" | "catalogue", string];
          return <div key={key} className={styles.unresolved}><p>QScout couldn&apos;t find this saved award ({id}) in today&apos;s catalogue. It may have been renamed or is temporarily unavailable.</p><button type="button" onClick={() => toggleSave(kind, id)}>Remove from saved</button></div>;
        })}

        <div className={styles.footer}>
          <Link className={`${styles.actionLink} ${styles.actionPrimary} ${styles.editLink}`} href="/scholarship">Edit general answers</Link>
        </div>
      </div>
    </div>

    <p className={styles.disclaimer}>QScout&apos;s eligibility summaries help you decide where to spend your time. Requirements, deadlines, and award amounts can change, so QScout labels anything that needs a final confirmation before you submit.</p>
  </main>;
```

- [ ] **Step 7: Check the parity contract by hand**

Walk the 21 numbered items in the spec's "Feature parity contract" against the file you just wrote and confirm each one is present. In particular: exactly one `data-tour-step` per target name; `id="card-{kind}-{id}"` and `tabIndex={-1}` on every row; `pageSize` still `8`; no `Sparkles` import left; no reference to any `scholarship-*` global class left in this file.

- [ ] **Step 8: Typecheck the file in isolation**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: no errors from `app/scholarships/page.tsx`. If the CSS module has not landed yet (Task 1 runs in parallel), the only acceptable error is `Cannot find module './scholarships.module.css'`; report it and stop rather than creating a stub file.

- [ ] **Step 9: Commit**

```bash
git add app/scholarships/page.tsx
git commit -m "Rebuild the /scholarships page as a ledger layout"
```

---

### Task 3: Verify, fix, and prove it in the browser

**Files:**
- Modify (only if a check fails): `app/scholarships/page.tsx`, `app/scholarships/scholarships.module.css`

**Interfaces:**
- Consumes: both files from Tasks 1 and 2.
- Produces: a green build, a green lint, a clean design-detector run, and a walked parity checklist.

- [ ] **Step 1: Build and lint**

```bash
npm run build && npm run lint && git diff --check
```
Expected: build succeeds, lint reports no errors, `git diff --check` is silent. Fix anything that fails, then re-run.

- [ ] **Step 2: Run the offline self-checks that could regress**

```bash
node scripts/check-catalogue-checklist.mts
node scripts/check-catalogue-application-checklist.mts
npx tsx scripts/check-eligibility-defaults.mts
```
Expected: all pass. No `app/lib` file changed, so a failure here means something unrelated broke and must be investigated before continuing.

- [ ] **Step 3: Run the design detector**

```bash
node /Users/henrique/.claude/skills/impeccable/scripts/detect.mjs --json app/scholarships/page.tsx app/scholarships/scholarships.module.css
```
Fix every finding it reports, in one batch.

- [ ] **Step 4: Browser pass — desktop, dark**

The dev server is already running at `http://localhost:3000`. Using the Claude-in-Chrome tools at 1440×900, walk `http://localhost:3000/scholarships` and confirm, with screenshots:
1. Each of the five filters selects, shows its count, and changes the list.
2. Typing in search filters the list; clearing it restores the view.
3. "Requirements" expands and collapses a row in place, and the chevron rotates.
4. Pagination Previous/Next work and "Showing X–Y of N" is correct; Previous is disabled on page 1.
5. The save toggle on a signed-out session shows the "Sign in to save scholarships" hint.
6. `?view=saved` shows the empty state.
7. `?highlight=<an id from the list>&highlightKind=catalogue` scrolls to and glows that row.
8. "Show me around" starts the tour and each of its four steps lands on a real element.

- [ ] **Step 5: Browser pass — mobile and light**

Resize to 390×844 and repeat items 1–4. Then toggle the theme and confirm at both sizes that text stays legible, the panel stays readable against the Silk background, and nothing overflows horizontally.

- [ ] **Step 6: Fix everything the two passes found, in one batch, then confirm with one more round**

Do not open-ended polish. One fix batch, one confirmation round, stop.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "Fix findings from the /scholarships ledger verification pass"
```

---

## Self-Review

**Spec coverage:** Problem → Tasks 1–2. Direction (rows, rail, typography, status marks, one motion moment) → Task 1 Steps 3–6, 10; Task 2 Steps 4–6. Scope → Global Constraints. Feature parity contract (21 items) → Task 2 Steps 4–7 and Task 3 Step 4. Layout → Task 1 Steps 3–4, 11. Row anatomy → Task 1 Step 6, Task 2 Steps 4–5. Tokens → Task 1 Step 2. Class contract → shared header. Motion → Task 1 Steps 10, 12. Accessibility → Task 1 Step 9, Task 2 Steps 4–6. Verification → Task 3.

**Placeholders:** none; every step names exact files, exact selectors, or exact code.

**Type consistency:** `rowStatusClass` and `StatusMark` take `EvaluationStatus`, which is already imported in `page.tsx`. `styles` is the module default import in both row components and the page body. `panelId` is unique per row (`requirements-{kind}-{id}`). `pageSize`, `activePage`, `orderedCards` are existing bindings used unchanged in the new pagination markup.
