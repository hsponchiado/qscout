# Why QScout Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the nav's "Sign out" button with a link to a new `/why-qscout` explainer page, and move sign-out itself to `/settings`.

**Architecture:** One new static page reusing the existing `SilkBackground` + page-shell CSS pattern already used by `/scholarships` and `/eligibility`; a small prop/JSX change in `CardNav`; and one new "Account" section added to the existing `/settings` form.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript. No new dependencies.

## Global Constraints

- `/why-qscout` content must use only claims already present in this project's CLAUDE.md (Product Purpose and Product Principles sections) — no new claims invented.
- Do not link `/why-qscout` from the pre-login `AuthScreen` — out of scope for this plan.
- `CardNav`'s topbar CTA slot keeps its existing `styles.cta` class/styling — only its element type (button → link), destination, and label change.
- The `/settings` "Sign out" action must be visually distinct from (not competing with) the primary "Save changes" button.
- Do not modify `/settings`'s existing profile fields, save flow, or any other section.

---

### Task 1: Add the `/why-qscout` page

**Files:**
- Create: `app/why-qscout/page.tsx`
- Modify: `app/globals.css:41` (append new CSS rules after the existing `.scholarship-check-page` overlay rule on that line)

**Interfaces:**
- Consumes: `SilkBackground` (`app/components/SilkBackground.tsx`, default export, props `{ speed, scale, color, noiseIntensity, rotation }` — same component already used by `/scholarships` and `/eligibility`) and `Logo` (`app/components/Logo.tsx`, default export, no props).
- Produces: a route at `/why-qscout` with no exported symbols other than the default page component — nothing else in this plan imports from this file.

- [ ] **Step 1: Create the page component**

Create `app/why-qscout/page.tsx`:

```tsx
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import SilkBackground from "../components/SilkBackground";
import Logo from "../components/Logo";

export default function WhyQScoutPage() {
  return <main className="why-qscout-page">
    <SilkBackground speed={5} scale={1} color="#11335D" noiseIntensity={1.5} rotation={0} />
    <div className="why-qscout-top"><Link className="why-qscout-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><Logo /></div>
    <section className="why-qscout-hero"><p className="eyebrow">ABOUT QSCOUT</p><h1>Why QScout<span>✦</span></h1><p>What this tool is, who it&apos;s for, and how it works.</p></section>
    <section className="why-qscout-card" aria-label="Why QScout">
      <div className="why-qscout-section">
        <h3>What QScout is</h3>
        <p>QScout is a scholarship discovery and eligibility assistant built specifically for Queen&apos;s University students. It helps you discover scholarships, bursaries, awards, and other funding routes, narrow a large catalogue using information you&apos;ve already supplied, understand published requirements without leaving QScout, and continue to the official Queen&apos;s page once a likely match has been identified.</p>
      </div>
      <div className="why-qscout-section">
        <h3>Not an official Queen&apos;s product</h3>
        <p>QScout is not affiliated with, endorsed by, or operated by Queen&apos;s University. &quot;Built for Queen&apos;s students&quot; describes who QScout is for, not official university status.</p>
      </div>
      <div className="why-qscout-section">
        <h3>How matching works</h3>
        <p>Matching is deterministic and rules-based, not AI-generated. QScout uses information such as your program, year, academic standing, financial need, and residency to distinguish strong matches from awards that still need review. Eligibility results are guidance, not a final award decision — the official scholarship description and the awarding institution always remain authoritative.</p>
      </div>
      <div className="why-qscout-section">
        <h3>Your answers, your control</h3>
        <p>Identity, residency, financial-need, and similar sensitive answers stay optional wherever possible and are never exposed publicly.</p>
      </div>
    </section>
  </main>;
}
```

- [ ] **Step 2: Add the page's CSS**

In `app/globals.css`, line 41 currently ends with:

```
.scholarship-check-page{background:var(--qc-157);isolation:isolate;overflow:hidden;position:relative}.scholarship-check-page>.web-threads-background{inset:0;pointer-events:none;position:absolute;z-index:0}.scholarship-check-page>.web-threads-background canvas{display:block;height:100%;width:100%}.scholarship-check-page>:not(.web-threads-background){position:relative;z-index:1}
```

Immediately after that line, add this new line:

```css
.why-qscout-page{background:var(--qc-157);isolation:isolate;overflow:hidden;position:relative;min-height:100vh;padding:28px 24px 60px}.why-qscout-page>.silk-background{inset:0;pointer-events:none;position:absolute;z-index:0}.why-qscout-page>.silk-background canvas{display:block;height:100%;width:100%}.why-qscout-page>:not(.silk-background){position:relative;z-index:1}.why-qscout-top,.why-qscout-hero,.why-qscout-card{margin-left:auto;margin-right:auto;max-width:760px}.why-qscout-top{align-items:center;display:flex;justify-content:space-between}.why-qscout-top img{height:42px;object-fit:contain;width:145px}.why-qscout-back{align-items:center;color:var(--qc-11);display:inline-flex;font-size:12px;font-weight:700;gap:7px;text-decoration:none}.why-qscout-back:hover{text-decoration:underline}.why-qscout-hero{color:var(--qc-11);padding:70px 0 30px}.why-qscout-hero .eyebrow{color:var(--qc-102)}.why-qscout-hero h1{color:var(--qc-11);font-size:48px;margin:0}.why-qscout-hero h1 span{color:var(--qc-101);font-size:29px;margin-left:7px}.why-qscout-hero>p:last-child{color:var(--qc-103);font-size:15px;line-height:1.5;margin:12px 0 0}.why-qscout-card{background:var(--qc-107);border:1px solid var(--qc-148);border-radius:18px;box-shadow:0 20px 48px var(--qc-109);padding:28px;display:grid;gap:22px}.why-qscout-section{border-top:1px solid var(--qc-57);padding-top:20px}.why-qscout-section:first-child{border-top:0;padding-top:0}.why-qscout-section h3{font-size:17px;letter-spacing:-.3px;margin:0 0 8px}.why-qscout-section p{color:var(--qc-89);font-size:13px;line-height:1.6;margin:0}
```

Then add this as its own new line anywhere below the other `@media(max-width:760px)` blocks in the file (e.g. directly after line 38's `.scholarship-check-page` media block):

```css
@media(max-width:760px){.why-qscout-page{padding:20px 16px 42px}.why-qscout-hero{padding:58px 0 26px}.why-qscout-hero h1{font-size:37px}.why-qscout-card{padding:19px}.why-qscout-top img{height:35px;width:120px}}
```

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`

With `npm run dev` running, load `http://localhost:3000/why-qscout` directly and confirm: the blue Silk background animates behind the content, the page shows all four sections ("What QScout is", "Not an official Queen's product", "How matching works", "Your answers, your control") with real text (not placeholders), and "Back to QScout" returns to `/`.

- [ ] **Step 4: Commit**

```bash
git add app/why-qscout/page.tsx app/globals.css
git commit -m "Add Why QScout explainer page"
```

---

### Task 2: Swap the nav CTA from Sign out to Why QScout

**Files:**
- Modify: `app/components/CardNav.tsx:17` (component signature), `app/components/CardNav.tsx:54` (the CTA element)
- Modify: `app/page.tsx:255-258` (remove the `signOut` function), `app/page.tsx:268` (remove the `onSignOut` prop)

**Interfaces:**
- Consumes: the `/why-qscout` route from Task 1 (the link target — Task 1 must be complete before this task's manual verification step, though the code change itself doesn't import anything new).
- Produces: `CardNav` becomes `export function CardNav()` — no props. Any future caller must not pass `onSignOut`.

- [ ] **Step 1: Update `CardNav`**

In `app/components/CardNav.tsx`, line 17 currently reads:

```tsx
export function CardNav({ onSignOut }: { onSignOut: () => Promise<void> }) {
```

Change it to:

```tsx
export function CardNav() {
```

Line 54 currently reads:

```tsx
        <button className={styles.cta} type="button" onClick={onSignOut}>Sign out</button>
```

Change it to:

```tsx
        <a className={styles.cta} href="/why-qscout">Why QScout</a>
```

- [ ] **Step 2: Remove sign-out plumbing from the home page**

In `app/page.tsx`, lines 255-258 currently read:

```tsx
  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut();
  };

```

Delete this entire block (all 5 lines, including the trailing blank line).

Line 268 (now shifted up by 5 lines after the deletion above) currently reads:

```tsx
      <CardNav onSignOut={signOut} />
```

Change it to:

```tsx
      <CardNav />
```

- [ ] **Step 3: Verify**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found` — this also confirms `CardNav`'s new no-props signature and its one remaining call site (`app/page.tsx`) agree, and that removing `signOut` didn't leave a dangling reference (TypeScript would fail to compile on an unresolved identifier).

With `npm run dev` running, sign in and load `/`. Confirm the nav's topbar button now reads "Why QScout" (not "Sign out") and clicking it navigates to `/why-qscout` without ending the session (the page should still show as authenticated if you navigate back to `/`).

- [ ] **Step 4: Commit**

```bash
git add app/components/CardNav.tsx app/page.tsx
git commit -m "Replace nav Sign out button with a Why QScout link"
```

---

### Task 3: Add Sign out to Settings

**Files:**
- Modify: `app/settings/page.tsx:6` (icon import), `app/settings/page.tsx:49` (add a `signOut` function near the existing `submit` function), `app/settings/page.tsx:75-77` (insert the new section)
- Modify: `app/globals.css` (append `.settings-signout` rule)

**Interfaces:**
- Consumes: `getSupabaseClient` (already imported in this file from `../lib/profile`) and `useRouter` (already imported and used as `router` in this file).
- Produces: nothing consumed elsewhere in this plan — this is the final task.

- [ ] **Step 1: Add the `signOut` function**

In `app/settings/page.tsx`, line 6 currently reads:

```tsx
import { ArrowLeft, Check, Save, Sparkles } from "lucide-react";
```

Change it to:

```tsx
import { ArrowLeft, Check, LogOut, Save, Sparkles } from "lucide-react";
```

Immediately after the existing `submit` function (after line 60's closing `};`, before line 62's `if (loading) return ...`), add:

```tsx

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    router.push("/");
  };
```

- [ ] **Step 2: Add the Account section to the form**

In `app/settings/page.tsx`, the "YOUR FUNDING SEARCH" section (line 75) currently ends with:

```tsx
      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">YOUR FUNDING SEARCH</p><h2>Scholarship routes</h2><p>Choose the kinds of funding and application effort you want QScout to compare.</p></div></div><div className="settings-chips">{scholarshipTypes.map((type) => <button type="button" className={profile.opportunityTypes.includes(type) ? "selected" : ""} onClick={() => update("opportunityTypes", toggle(profile.opportunityTypes, type))} key={type}>{profile.opportunityTypes.includes(type) && <Check size={14} />}{type}</button>)}</div><div className="settings-grid settings-grid-two settings-search-preferences"><label>Preferred award size<select value={profile.fundingAmount ?? ""} onChange={(event) => update("fundingAmount", event.target.value)}><option value="">Choose an answer</option>{fundingAmounts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label><label>Application effort<select value={profile.applicationEffort ?? ""} onChange={(event) => update("applicationEffort", event.target.value)}><option value="">Choose an answer</option>{applicationEfforts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label></div><label className="settings-exclusions">Anything you don&apos;t want to see?<input value={profile.exclusions.join(", ")} onChange={(event) => update("exclusions", event.target.value.split(",").map((value) => value.trim()).filter(Boolean))} placeholder="e.g. awards requiring a separate reference" /></label></section>

      <div className="settings-footer">
```

Insert a new section between that `</section>` and the `<div className="settings-footer">` line:

```tsx
      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">ACCOUNT</p><h2>Session</h2></div></div><button className="settings-signout" type="button" onClick={() => void signOut()}><LogOut size={15} />Sign out</button></section>
```

The result should read, in order: the "YOUR FUNDING SEARCH" `</section>`, then this new Account section, then the existing `<div className="settings-footer">` line — unchanged otherwise.

- [ ] **Step 3: Add the button's CSS**

In `app/globals.css`, find the line starting with `.settings-page{` (it ends with `.settings-loading .settings-back{color:var(--qc-98);justify-content:center}`). Immediately after that exact substring, on the same line, append:

```css
.settings-signout{align-items:center;background:var(--qc-53);border:1px solid var(--qc-92);border-radius:8px;color:var(--qc-90);cursor:pointer;display:inline-flex;font-size:12px;font-weight:700;gap:6px;padding:10px 14px}.settings-signout:hover{background:var(--qc-125);border-color:var(--qc-97);color:var(--qc-98)}
```

- [ ] **Step 4: Verify**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`

With `npm run dev` running, sign in and load `/settings`. Confirm a new "ACCOUNT / Session" section appears below "Scholarship routes" and above the save bar, styled visibly differently from the "Save changes" button (not the same solid purple). Click "Sign out" and confirm you're redirected to `/` and shown the signed-out `AuthScreen` (not still-authenticated content) — this confirms the session actually ended, not just that the button is wired to a function.

Also confirm the existing "Save changes" flow (edit a field, click Save changes) still works unaffected.

- [ ] **Step 5: Commit**

```bash
git add app/settings/page.tsx app/globals.css
git commit -m "Add Sign out to Settings"
```

---

## Verification

1. `npx tsc --noEmit -p .` clean (checked in every task).
2. `npm run build` succeeds.
3. `git diff --check` clean.
4. End-to-end manual pass: sign in → confirm nav shows "Why QScout" not "Sign out" → click it, read the page → go to `/settings` → confirm the profile form still saves correctly → sign out from `/settings` → confirm you land on the signed-out `AuthScreen`.
