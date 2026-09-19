# Onboarding resumax-style redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle QScout's onboarding (`app/components/Onboarding.tsx`, `app/components/Onboarding.module.css`) to use resumax.ai's onboarding layout patterns — a single top bar (back arrow + wordmark + continuous fill progress bar + step counter) and full-width stacked choice rows with a right-aligned checkmark instead of native `<select>` dropdowns for short option lists — while keeping QScout's existing warm off-white card, brand colors, 4-step flow, and all validation logic unchanged.

**Architecture:** Pure presentational change to one existing component and its CSS module. No new files, no new dependencies, no changes to `StudentProfile`, `app/lib/profile.ts`, or the `valid`/`submit` logic in `Onboarding.tsx`. A new `SingleSelectRows` helper function (module scope, inside `Onboarding.tsx`) replaces seven `<select>` elements; two existing multi-select toggle-button fields are restyled onto the same row markup.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, CSS Modules, `lucide-react` icons (already imported: `ArrowLeft`, `ArrowRight`, `Check`, `Sparkles`).

## Global Constraints

- Visual/structural restyle only — no change to the 4-step grouping, the fields that exist, or per-step validation (`valid` in `Onboarding.tsx:50-56`).
- No dark full-bleed theme — keep the existing off-white `.panel` card over the animated `grainient` background and the existing brand color variables (no new colors introduced; reuse `--qc-72`, `--qc-180`, `--qc-183`, `--qc-190`, `--qc-200`, `--qc-207`, `--qc-11`, all already used elsewhere in this file).
- No "Skip for now" link.
- No split into one-question-per-screen.
- `program` stays a native `<select>` (too many options for a row list). `name` stays a text `<input>`.
- Reference spec: `docs/superpowers/specs/2026-09-14-onboarding-resumax-redesign-design.md`.

---

### Task 1: CSS foundation — rewrite `Onboarding.module.css`

**Files:**
- Modify: `app/components/Onboarding.module.css` (full-file replacement)

**Interfaces:**
- Produces (class names later tasks' JSX will reference): `.topbar`, `.brandMark`, `.track`, `.stepCount`, `.back`, `.backSpacer`, `.rowList`, `.row`, `.selected` (already existed, reused), plus all pre-existing classes still used unchanged: `.page`, `.panel`, `.step`, `.eyebrow`, `.intro`, `.queen`, `.queen span`, `.queen b`, `.fields`, `.message`, `.label`, `.label em`, `.actions`, `.next`, `.footer`, `.helper`.
- Removes (no longer produced, must not be referenced by any later task): `.brand`, `.brand div`, `.brand img`, `.progress`, `.progress span`, `.progress .done`, `.choices`, `.choices button` (and its `:hover`/`:active`/`.selected` variants), `.two`.

- [ ] **Step 1: Replace the file contents**

Read the current file first (`app/components/Onboarding.module.css`), then replace its entire contents with:

```css
.page{min-height:100vh;display:grid;place-items:center;padding:32px 20px;position:relative}
.panel{width:min(600px,100%);background:var(--qc-78);backdrop-filter:blur(20px);border:1px solid var(--qc-158);border-radius:22px;box-shadow:0 24px 70px var(--qc-174);padding:28px 34px 23px;position:relative}
.topbar{display:flex;align-items:center;gap:12px;margin:0 0 30px}
.brandMark img{display:block;width:auto;height:26px;object-fit:contain;object-position:left center}
.track{flex:1;height:4px;border-radius:4px;background:var(--qc-200);overflow:hidden}
.track b{display:block;height:100%;background:var(--qc-72);border-radius:4px;transition:width .2s ease}
.stepCount{font-size:10px;font-weight:700;letter-spacing:.08em;color:var(--qc-190);white-space:nowrap}
.back{background:transparent;border:1px solid var(--qc-180);border-radius:9px;color:var(--qc-183);cursor:pointer;display:grid;height:34px;place-items:center;padding:0;transition:background-color .15s ease;width:34px}
.back:hover{background:var(--qc-207)}
.back:active{transform:scale(.96)}
.backSpacer{width:34px;height:34px}
.step{min-height:335px;animation:step-in .22s ease-out}
@keyframes step-in{from{opacity:0;transform:translateX(var(--step-dir,12px))}to{opacity:1;transform:translateX(0)}}
.eyebrow{font-size:10px;font-weight:700;letter-spacing:.11em;color:var(--qc-175);margin:0 0 10px}
.step h1{font-family:Newsreader,serif;font-size:40px;line-height:1;letter-spacing:-1.2px;margin:0;color:var(--qc-176)}
.intro{color:var(--qc-177);font-size:14px;line-height:1.5;margin:12px 0 27px}
.queen{background:var(--qc-201);border:1px solid var(--qc-202);border-radius:9px;display:flex;justify-content:space-between;margin:-7px 0 14px;padding:10px 12px}
.queen span{color:var(--qc-72);font-size:10px;font-weight:700;letter-spacing:.08em}
.queen b{color:var(--qc-203);font-size:11px}
.fields{display:grid;gap:14px}
.fields label{display:grid;gap:6px;color:var(--qc-178);font-size:12px;font-weight:700}
.fields input,.fields select{background:var(--qc-179);border:1px solid var(--qc-180);border-radius:9px;color:var(--qc-183);font:400 14px 'DM Sans',sans-serif;height:45px;padding:0 12px;width:100%;outline-color:var(--qc-72)}
.rowList{display:flex;flex-direction:column;gap:8px;margin-bottom:22px}
.rowList .row{align-items:center;background:var(--qc-179);border:1px solid var(--qc-180);border-radius:10px;color:var(--qc-183);cursor:pointer;display:flex;font:500 13px 'DM Sans',sans-serif;justify-content:space-between;padding:12px 14px;transition:background-color .15s ease,border-color .15s ease,transform .1s ease;width:100%}
.rowList .row:hover{border-color:var(--qc-72)}
.rowList .row:active{transform:scale(.98)}
.rowList .row.selected{background:var(--qc-72);border-color:var(--qc-72);color:var(--qc-11)}
.message{background:var(--qc-186);border:1px solid var(--qc-187);border-radius:8px;color:var(--qc-188);font-size:12px;line-height:1.4;margin:16px 0 0;padding:10px}
.label{font-size:12px;font-weight:700;color:var(--qc-178);margin:0 0 9px}
.label em{font-style:normal;font-weight:400;color:var(--qc-204)}
.actions{display:flex;justify-content:flex-end;align-items:center;margin-top:20px}
.actions button{border:0;border-radius:9px;display:flex;align-items:center;gap:7px;font:600 13px 'DM Sans',sans-serif;height:45px;padding:0 15px;cursor:pointer;transition:background-color .15s ease,transform .1s ease}
.actions button:active:not(:disabled){transform:scale(.96)}
.next{background:var(--qc-72);color:var(--qc-11)}
.next:hover{background:var(--qc-184)}
.next:disabled{background:var(--qc-205);cursor:not-allowed}
.footer{font-size:10px;color:var(--qc-190);text-align:center;margin:23px 0 0}
.helper{color:var(--qc-208);font-size:12px;line-height:1.45;margin:2px 0 0}
@media(prefers-reduced-motion:reduce){.step{animation:none}}
@media(max-width:560px){
  .panel{padding:26px 22px 22px;width:100%}
  .step h1{font-size:34px}
  .step{min-height:390px}
  .topbar{gap:8px}
  .stepCount{font-size:9px}
}
```

Notes on what changed vs. the original file: `.brand`/`.brand div`/`.progress*` are replaced by `.topbar`/`.brandMark img`/`.track`/`.track b`/`.stepCount`/`.back`/`.backSpacer`; `.choices*` is replaced by `.rowList`/`.row` (reusing the pre-existing `.selected` class name via the compound `.row.selected` selector); `.two` is removed (nothing will use a 2-column grid after Tasks 3-5); `.step h1` font-size goes from 37px/31px to 40px/34px; `.actions` changes from `justify-content:space-between` to `flex-end` (it will only ever contain the Continue/Submit button after Task 2); the two previously-duplicated `.page`/`.panel` override blocks are consolidated into single rules with their final effective values; `.queen`/`.queen span`/`.queen b` are carried over unchanged (pre-existing, unused by current JSX, out of scope for this change).

- [ ] **Step 2: Run the build and lint**

Run: `npm run build && npm run lint`
Expected: both succeed. (The build will still reference the old JSX that uses `styles.brand`/`styles.progress`/`styles.done`/`styles.choices`/`styles.two` until Task 2-5 land — TypeScript/Next.js does not error on an unused-but-still-referenced-at-runtime CSS Modules class, and does not error on a *removed* class still referenced from JSX either, since CSS Modules class lookups are just string property access with no compile-time check. The app will render with those specific elements unstyled until the matching JSX task lands. This is expected and fine for a one-file-at-a-time task sequence — do not skip ahead and touch `Onboarding.tsx` in this task.)

- [ ] **Step 3: Commit**

```bash
git add app/components/Onboarding.module.css
git commit -m "Rewrite Onboarding CSS for resumax-style top bar and row lists"
```

---

### Task 2: Top bar — replace brand/dot-progress with back arrow + logo + fill bar + step counter

**Files:**
- Modify: `app/components/Onboarding.tsx:73-77` (top of panel)
- Modify: `app/components/Onboarding.tsx:130-133` (bottom actions row)

**Interfaces:**
- Consumes: `.topbar`, `.brandMark`, `.track`, `.stepCount`, `.back`, `.backSpacer` from Task 1's CSS.
- Produces: no new exports; this task only changes what's inside the existing `Onboarding` component's JSX.

- [ ] **Step 1: Replace the brand+progress block with the top bar**

In `app/components/Onboarding.tsx`, find:

```tsx
    <section className={styles.panel}>
      <div className={styles.brand}><Logo /></div>
      <div className={styles.progress} aria-label={`Onboarding step ${step} of 4`}>
        {[1, 2, 3, 4].map((value) => <span className={step >= value ? styles.done : ""} key={value} />)}
      </div>
      <form onSubmit={submit}>
```

Replace with:

```tsx
    <section className={styles.panel}>
      <div className={styles.topbar}>
        {step > 1
          ? <button type="button" className={styles.back} aria-label="Back" onClick={() => { setDirection(-1); setStep(step - 1); }}><ArrowLeft size={17} /></button>
          : <span className={styles.backSpacer} />}
        <div className={styles.brandMark}><Logo /></div>
        <div className={styles.track} aria-label={`Onboarding step ${step} of 4`}><b style={{ width: `${(step / 4) * 100}%` }} /></div>
        <span className={styles.stepCount}>STEP {step}/4</span>
      </div>
      <form onSubmit={submit}>
```

- [ ] **Step 2: Remove the Back button from the bottom actions row**

Find:

```tsx
        {error && <p className={styles.message}>{error}</p>}
        <div className={styles.actions}>
          {step > 1 ? <button className={styles.back} type="button" onClick={() => { setDirection(-1); setStep(step - 1); }}><ArrowLeft size={17} /> Back</button> : <span />}
          {step < 4 ? <button className={styles.next} type="button" disabled={!valid} onClick={() => { setDirection(1); setStep(step + 1); }}>Continue <ArrowRight size={17} /></button> : <button className={styles.next} disabled={!valid || saving} type="submit">{saving ? "Building your matches…" : "Find my scholarships"} <Sparkles size={16} /></button>}
        </div>
```

Replace with:

```tsx
        {error && <p className={styles.message}>{error}</p>}
        <div className={styles.actions}>
          {step < 4 ? <button className={styles.next} type="button" disabled={!valid} onClick={() => { setDirection(1); setStep(step + 1); }}>Continue <ArrowRight size={17} /></button> : <button className={styles.next} disabled={!valid || saving} type="submit">{saving ? "Building your matches…" : "Find my scholarships"} <Sparkles size={16} /></button>}
        </div>
```

- [ ] **Step 3: Run the build and lint**

Run: `npm run build && npm run lint`
Expected: both succeed with no errors (there will still be `styles.choices`/`styles.two` references lower in the file from steps 3/4 fields not yet converted — those classes no longer exist in the CSS module after Task 1, which is fine: an unresolved CSS Modules property access just evaluates to `undefined`, so `className={undefined}` renders with no class, not a build error).

- [ ] **Step 4: Manual check**

Run `npm run dev`, open `/` and get to onboarding with a fresh/cleared profile (or `/settings` → sign out → sign up fresh, or clear the relevant Supabase profile row for a test account). Confirm:
- Step 1: no back arrow (spacer only), logo visible, bar filled ~25%, "STEP 1/4" shown.
- Click Continue → step 2: back arrow appears, bar ~50%, "STEP 2/4".
- Click the back arrow → returns to step 1 with the existing slide-in animation direction reversed, bar back to ~25%.

- [ ] **Step 5: Commit**

```bash
git add app/components/Onboarding.tsx
git commit -m "Replace onboarding dot-progress with resumax-style top bar"
```

---

### Task 3: `SingleSelectRows` helper + convert step 1's Year field

**Files:**
- Modify: `app/components/Onboarding.tsx:20-21` (add helper after `toggle`)
- Modify: `app/components/Onboarding.tsx:83-89` (step 1 fields)

**Interfaces:**
- Produces: `SingleSelectRows(props: { options: { value: string; label: string }[]; value: string; onChange: (value: string) => void }): JSX.Element` — a module-scope function in `Onboarding.tsx`, used by this task and Tasks 4-5.
- Consumes: `.rowList`, `.row`, `.selected` from Task 1's CSS; `Check` from the existing `lucide-react` import.

- [ ] **Step 1: Add the `SingleSelectRows` helper**

Find:

```tsx
const toggle = (items: string[], item: string) =>
  items.includes(item) ? items.filter((value) => value !== item) : [...items, item];
```

Replace with:

```tsx
const toggle = (items: string[], item: string) =>
  items.includes(item) ? items.filter((value) => value !== item) : [...items, item];

function SingleSelectRows({ options, value, onChange }: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return <div className={styles.rowList}>
    {options.map((option) => <button type="button" key={option.value} className={`${styles.row} ${value === option.value ? styles.selected : ""}`} onClick={() => onChange(option.value)}>
      <span>{option.label}</span>
      {value === option.value && <Check size={15} />}
    </button>)}
  </div>;
}
```

- [ ] **Step 2: Convert the Year field in step 1**

Find:

```tsx
          <div className={styles.fields}>
            <label>Your name<input autoFocus value={profile.name} onChange={(event) => set("name", event.target.value)} placeholder="e.g. John" /></label>
            <div className={styles.two}>
              <label>Program<select value={profile.program} onChange={(event) => set("program", event.target.value)}><option value="">Choose your program</option>{programs.map((program) => <option value={program} key={program}>{program}</option>)}</select></label>
              <label>Year<select value={profile.year} onChange={(event) => set("year", event.target.value)}><option value="">Choose</option><option value="1">First year</option><option value="2">Second year</option><option value="3">Third year</option><option value="4">Fourth year+</option></select></label>
            </div>
          </div>
```

Replace with:

```tsx
          <div className={styles.fields}>
            <label>Your name<input autoFocus value={profile.name} onChange={(event) => set("name", event.target.value)} placeholder="e.g. John" /></label>
            <label>Program<select value={profile.program} onChange={(event) => set("program", event.target.value)}><option value="">Choose your program</option>{programs.map((program) => <option value={program} key={program}>{program}</option>)}</select></label>
          </div>
          <p className={styles.label}>Year</p>
          <SingleSelectRows
            options={[{ value: "1", label: "First year" }, { value: "2", label: "Second year" }, { value: "3", label: "Third year" }, { value: "4", label: "Fourth year+" }]}
            value={profile.year}
            onChange={(value) => set("year", value)}
          />
```

(Program and Year no longer share the `.two` two-column grid — Year is now a full-width row list below Program, matching resumax's full-width rows. `.two` is unused after this task's sibling Tasks 4-5 also drop it; the CSS module no longer defines it as of Task 1, so this is just removing the now-dead reference.)

- [ ] **Step 3: Run the build and lint**

Run: `npm run build && npm run lint`
Expected: both succeed.

- [ ] **Step 4: Manual check**

On step 1: confirm Name input and Program dropdown still work as before, and Year now renders as four full-width stacked rows; clicking one selects it (accent background, checkmark on the right, the previously-selected row deselects); confirm the Continue button's disabled state still correctly requires name + program + year (`valid` logic untouched).

- [ ] **Step 5: Commit**

```bash
git add app/components/Onboarding.tsx
git commit -m "Add SingleSelectRows helper and convert onboarding Year field to rows"
```

---

### Task 4: Convert step 2's four fields to `SingleSelectRows`

**Files:**
- Modify: `app/components/Onboarding.tsx:96-103` (step 2 fields)

**Interfaces:**
- Consumes: `SingleSelectRows` from Task 3; `studyStages`, `academicStandings`, `financialNeedOptions`, `residencyOptions` (already imported from `../lib/scholarship-profile`).

- [ ] **Step 1: Convert all four step 2 fields**

Find:

```tsx
          <div className={styles.fields}>
            <label>What best describes your study stage?<select value={profile.studyStage} onChange={(event) => set("studyStage", event.target.value)}><option value="">Choose an answer</option>{studyStages.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            <div className={styles.two}>
              <label>Academic standing<select value={profile.academicStanding} onChange={(event) => set("academicStanding", event.target.value)}><option value="">Choose an answer</option>{academicStandings.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
              <label>Do you expect financial need?<select value={profile.financialNeed} onChange={(event) => set("financialNeed", event.target.value)}><option value="">Choose an answer</option>{financialNeedOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            </div>
            <label>Citizenship or residency<select value={profile.residency} onChange={(event) => set("residency", event.target.value)}><option value="">Choose an answer</option>{residencyOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
          </div>
```

Replace with:

```tsx
          <p className={styles.label}>What best describes your study stage?</p>
          <SingleSelectRows options={studyStages} value={profile.studyStage ?? ""} onChange={(value) => set("studyStage", value)} />
          <p className={styles.label}>Academic standing</p>
          <SingleSelectRows options={academicStandings} value={profile.academicStanding ?? ""} onChange={(value) => set("academicStanding", value)} />
          <p className={styles.label}>Do you expect financial need?</p>
          <SingleSelectRows options={financialNeedOptions} value={profile.financialNeed ?? ""} onChange={(value) => set("financialNeed", value)} />
          <p className={styles.label}>Citizenship or residency</p>
          <SingleSelectRows options={residencyOptions} value={profile.residency ?? ""} onChange={(value) => set("residency", value)} />
```

(`profile.studyStage`/`academicStanding`/`financialNeed`/`residency` are `string | undefined` on `StudentProfile` — `?? ""` matches the `value=""` sentinel `SingleSelectRows` expects, same sentinel the original `<select>`'s empty `<option value="">` used.)

- [ ] **Step 2: Run the build and lint**

Run: `npm run build && npm run lint`
Expected: both succeed.

- [ ] **Step 3: Manual check**

On step 2: confirm all four fields render as stacked row lists, each independently single-select (choosing one option in one group doesn't affect the others), and the Continue button's disabled state still requires all four (`valid` logic untouched).

- [ ] **Step 4: Commit**

```bash
git add app/components/Onboarding.tsx
git commit -m "Convert onboarding step 2 fields to SingleSelectRows"
```

---

### Task 5: Convert step 4's two fields, migrate multi-select fields to row lists, full walkthrough

**Files:**
- Modify: `app/components/Onboarding.tsx:110-111` (step 3 eligibility groups)
- Modify: `app/components/Onboarding.tsx:119-124` (step 4 funding routes + two fields)

**Interfaces:**
- Consumes: `SingleSelectRows` from Task 3; `fundingAmounts`, `applicationEfforts`, `eligibilityGroups`, `scholarshipTypes` (already imported).

- [ ] **Step 1: Migrate step 3's eligibility groups to row-list markup**

Find:

```tsx
          <p className={styles.label}>Eligibility groups <em>optional</em></p>
          <div className={`${styles.choices} ph-no-capture`}>{eligibilityGroups.map((group) => <button type="button" className={profile.eligibilityGroups?.includes(group) ? styles.selected : ""} onClick={() => set("eligibilityGroups", toggle(profile.eligibilityGroups ?? [], group))} key={group}>{profile.eligibilityGroups?.includes(group) && <Check size={15} />}{group}</button>)}</div>
```

Replace with:

```tsx
          <p className={styles.label}>Eligibility groups <em>optional</em></p>
          <div className={`${styles.rowList} ph-no-capture`}>{eligibilityGroups.map((group) => <button type="button" key={group} className={`${styles.row} ${profile.eligibilityGroups?.includes(group) ? styles.selected : ""}`} onClick={() => set("eligibilityGroups", toggle(profile.eligibilityGroups ?? [], group))}><span>{group}</span>{profile.eligibilityGroups?.includes(group) && <Check size={15} />}</button>)}</div>
```

(The `ph-no-capture` class stays — see CLAUDE.md's PostHog note: these are self-disclosed identity labels and must stay excluded from autocapture.)

- [ ] **Step 2: Convert step 4's funding routes, funding amount, and application effort**

Find:

```tsx
          <p className={styles.label}>Funding routes</p>
          <div className={styles.choices}>{scholarshipTypes.map((type) => <button type="button" className={profile.opportunityTypes.includes(type) ? styles.selected : ""} onClick={() => set("opportunityTypes", toggle(profile.opportunityTypes, type))} key={type}>{profile.opportunityTypes.includes(type) && <Check size={15} />}{type}</button>)}</div>
          <div className={styles.fields}>
            <div className={styles.two}>
              <label>Preferred award size<select value={profile.fundingAmount} onChange={(event) => set("fundingAmount", event.target.value)}><option value="">Choose an answer</option>{fundingAmounts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
              <label>Application effort<select value={profile.applicationEffort} onChange={(event) => set("applicationEffort", event.target.value)}><option value="">Choose an answer</option>{applicationEfforts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            </div>
          </div>
```

Replace with:

```tsx
          <p className={styles.label}>Funding routes</p>
          <div className={styles.rowList}>{scholarshipTypes.map((type) => <button type="button" key={type} className={`${styles.row} ${profile.opportunityTypes.includes(type) ? styles.selected : ""}`} onClick={() => set("opportunityTypes", toggle(profile.opportunityTypes, type))}><span>{type}</span>{profile.opportunityTypes.includes(type) && <Check size={15} />}</button>)}</div>
          <p className={styles.label}>Preferred award size</p>
          <SingleSelectRows options={fundingAmounts} value={profile.fundingAmount ?? ""} onChange={(value) => set("fundingAmount", value)} />
          <p className={styles.label}>Application effort</p>
          <SingleSelectRows options={applicationEfforts} value={profile.applicationEffort ?? ""} onChange={(value) => set("applicationEffort", value)} />
```

- [ ] **Step 3: Run the build and lint**

Run: `npm run build && npm run lint`
Expected: both succeed. `git diff --check` should also be run and pass (no whitespace errors) since this is the last code task.

Run: `git diff --check`
Expected: no output (no trailing-whitespace/conflict-marker issues).

- [ ] **Step 4: Full manual walkthrough**

Run `npm run dev`, with a fresh/cleared profile walk all 4 steps end to end:
1. Step 1: name, program (still a dropdown), year (rows) — Continue enabled only once all three are set.
2. Step 2: all four fields as independent single-select row groups — Continue enabled only once all four are set.
3. Step 3: eligibility groups as multi-select rows (multiple stay selected at once, each togglable independently) — Continue always enabled (optional step).
4. Step 4: funding routes (multi-select rows) + preferred award size + application effort (single-select rows) — submit button enabled only once funding routes has at least one selection and both single-selects are set.
5. Use the back arrow in the top bar from step 4 back to step 1 — confirm all previously-entered answers are preserved (state is untouched by this change, but verify no regression) and the fill bar/step counter track correctly at each step.
6. Submit on step 4 with valid answers — confirm the existing save flow (`onComplete`) still fires and the app proceeds to the dashboard as before.
7. Resize to a mobile width (or use dev tools device emulation ≤560px) and re-check all 4 steps — row lists stack full-width and remain tappable, top bar stays legible.

- [ ] **Step 5: Commit**

```bash
git add app/components/Onboarding.tsx
git commit -m "Convert onboarding step 3/4 fields to row-list style"
```
