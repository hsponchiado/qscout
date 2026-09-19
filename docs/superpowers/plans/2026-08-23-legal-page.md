# Legal Page (Terms of Service & Privacy Policy) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a combined `/legal` page containing QScout's Terms of Service and Privacy Policy, and link to it from the sign-up acknowledgement checkbox and the main navigation.

**Architecture:** One new static route (`app/legal/page.tsx`) that reuses the existing `why-qscout-*` global CSS classes and structural pattern from `app/why-qscout/page.tsx` — no new CSS. Two small edits wire it into the rest of the app: the sign-up checkbox in `app/components/AuthScreen.tsx` gains links to it, and `app/components/CardNav.tsx` gains one navigation entry.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript. No test framework — this is a static content page with no matching/persistence/auth logic, so no `scripts/check-*.mts` script is warranted (matches this repo's convention of reserving those scripts for matching, parsing, and persistence logic).

## Global Constraints

- Content must accurately reflect QScout's actual data flows (Supabase, Resend, Google Gemini, Vercel) as already verified in the design spec — do not paraphrase away specific facts (e.g. which fields are excluded from the Gemini chat whitelist).
- The page is not gated behind authentication — anyone can view `/legal` at any time, matching `/why-qscout`.
- No new CSS classes or files — reuse `why-qscout-*` classes from `app/globals.css` exactly as `app/why-qscout/page.tsx` already does.
- The sign-up checkbox must remain `required` and must continue to also convey the existing "unofficial, not affiliated with Queen's University" acknowledgement — this fix extends that checkbox's text, it does not replace or remove it.
- Contact email throughout: `qscout@sponch.dev`. Operator name: Henrique. Governing law: Ontario, Canada / PIPEDA.

---

### Task 1: Add the `/legal` page and link to it from sign-up and navigation

**Files:**
- Create: `app/legal/page.tsx`
- Modify: `app/components/AuthScreen.tsx:1-7` (add `Link` import), `app/components/AuthScreen.tsx:94` (extend the sign-up checkbox)
- Modify: `app/components/CardNav.tsx:11-15` (add a nav entry)

**Interfaces:**
- Consumes: the global CSS classes `why-qscout-page`, `why-qscout-top`, `why-qscout-back`, `why-qscout-hero`, `why-qscout-card`, `why-qscout-section` (already defined in `app/globals.css:35`, used unmodified — no new selectors needed).
- Produces: the route `/legal`, reachable at `/legal#privacy` and `/legal#terms` via anchor ids on the two `<section>` elements. No exported functions or types — this is a page-only change.

- [ ] **Step 1: Create the `/legal` page**

Create `app/legal/page.tsx`:

```tsx
"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft } from "lucide-react";
import Logo from "../components/Logo";

const SilkBackground = dynamic(() => import("../components/SilkBackground"), { ssr: false });

export default function LegalPage() {
  return <main className="why-qscout-page">
    <SilkBackground speed={5} scale={1} color="#11335D" noiseIntensity={1.5} rotation={0} />
    <div className="why-qscout-top"><Link className="why-qscout-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><Link href="/" aria-label="QScout home"><Logo /></Link></div>
    <section className="why-qscout-hero"><p className="eyebrow">ABOUT QSCOUT</p><h1>Legal<span>✦</span></h1><p>Terms of Service and Privacy Policy for QScout. Last updated: August 23, 2026.</p></section>
    <section className="why-qscout-card" aria-label="Legal">
        <div id="privacy" className="why-qscout-section">
          <h3>Who operates QScout</h3>
          <p>QScout is operated by Henrique, an individual developer. QScout is not affiliated with, endorsed by, or operated by Queen&apos;s University.</p>
        </div>
        <div className="why-qscout-section">
          <h3>What QScout collects</h3>
          <p>When you create an account, QScout stores your account email and password (via Supabase Auth), and the profile information you provide: your name, program, year, study stage, academic standing, financial need, residency, eligibility groups, preferred funding amount, acceptable application effort, career interests, skills, and excluded scholarship types. QScout also stores which scholarships you&apos;ve saved, their application status, and your notification preferences (deadline reminders and the weekly quick-wins email).</p>
        </div>
        <div className="why-qscout-section">
          <h3>What stays on your device</h3>
          <p>Your individual answers to scholarship-specific eligibility questions are stored only on your own device (browser local storage), never sent to QScout&apos;s servers, and are cleared automatically when you sign out. They are not synchronized across devices.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Who QScout shares data with</h3>
          <p>QScout uses a small number of service providers, and shares only what each one needs to do its job: Supabase for authentication and database storage (access is restricted to your own account via Row Level Security); Resend for delivering your sign-up confirmation code, deadline reminder emails, and the weekly nudge email; Google Gemini for the optional chat assistant — only if you use it, and only a limited set of fields (your name, program, year, study stage, academic standing, funding amount, application effort, interests, skills, and excluded types). Your residency, financial need, and eligibility-group answers are never sent to Gemini, enforced directly in QScout&apos;s code. Vercel hosts the application itself. QScout does not sell your data or share it with anyone else.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Sensitive information</h3>
          <p>Residency, financial need, and eligibility-group (identity) questions are optional wherever QScout&apos;s matching logic allows it, and your answers to them are never shown publicly or to other users.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Your rights</h3>
          <p>You can update most of your information yourself in Settings. To access, correct, or delete your account data, email qscout@sponch.dev — account data is deleted within 30 days of a verified request.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Governing law</h3>
          <p>This policy is governed by the laws of Ontario, Canada, and Canada&apos;s Personal Information Protection and Electronic Documents Act (PIPEDA).</p>
        </div>
        <div className="why-qscout-section">
          <h3>Contact</h3>
          <p>Questions about this policy: qscout@sponch.dev.</p>
        </div>
        <div id="terms" className="why-qscout-section">
          <h3>What QScout is</h3>
          <p>QScout is a scholarship discovery and eligibility assistant built for Queen&apos;s University students. QScout is not affiliated with, endorsed by, or operated by Queen&apos;s University.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Guidance, not a decision</h3>
          <p>Eligibility results shown in QScout are guidance to help you narrow down scholarships worth investigating — they are not a final award decision. The official scholarship description published by Queen&apos;s, and Queen&apos;s itself, are always the authoritative source. QScout does not guarantee that any listed award is currently open, unchanged from its published source, or accurately summarized.</p>
        </div>
        <div className="why-qscout-section">
          <h3>No warranty</h3>
          <p>QScout is provided &quot;as is,&quot; without warranty of any kind. QScout is not liable for missed deadlines, denied applications, or any decision made based on information shown in QScout.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Your account</h3>
          <p>You must provide accurate information and keep your account credentials secure. Each person may hold one account. You must be eligible to attend or be attending post-secondary study to use QScout&apos;s core features.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Acceptable use</h3>
          <p>Do not scrape, automate, or abuse QScout&apos;s services, misuse the chat assistant, or attempt to circumvent its access controls.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Ending your account</h3>
          <p>QScout may suspend or terminate an account that violates these terms. You may stop using QScout and delete your account at any time by contacting qscout@sponch.dev.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Changes to these terms</h3>
          <p>These terms may be updated from time to time; the &quot;Last updated&quot; date above reflects the most recent change. Continuing to use QScout after a change means you accept the updated terms.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Governing law</h3>
          <p>These terms are governed by the laws of Ontario, Canada.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Contact</h3>
          <p>Questions about these terms: qscout@sponch.dev.</p>
        </div>
    </section>
  </main>;
}
```

Note: the `id="privacy"`/`id="terms"` attributes are placed directly on the first `why-qscout-section` div of each policy (not on a new wrapping element), so every `why-qscout-section` div remains a flat, direct child of `why-qscout-card` — structurally identical to `why-qscout`'s existing page, with the exact same CSS grid/gap and `:first-child{border-top:0}` behavior already proven to work there. No new CSS, no restructuring risk.

- [ ] **Step 2: Verify the page renders correctly**

Run:
```bash
npm run dev
```

Note the port it prints (3000, or the next free port if occupied). Open `http://localhost:<port>/legal` in a browser (or use browser automation) and confirm:
- Both policy sections are visible, in order, with consistent spacing between every subsection (matching `/why-qscout`'s existing visual rhythm, since the markup is structurally identical).
- `http://localhost:<port>/legal#privacy` scrolls to "Who operates QScout"; `http://localhost:<port>/legal#terms` scrolls to "What QScout is".
- The "Back to QScout" link and logo both navigate to `/`.
- Resize to a mobile viewport (or use browser automation's device emulation) and confirm the page remains readable — no overflow, text still legible, matching the `@media(max-width:760px)` rules `why-qscout-page` already has in `app/globals.css:38`.

- [ ] **Step 3: Extend the sign-up acknowledgement checkbox**

In `app/components/AuthScreen.tsx`, add `Link` to the imports:

```tsx
import { FormEvent, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, LockKeyhole, Mail, Sparkles } from "lucide-react";
import Link from "next/link";
import { getSupabaseClient } from "../lib/profile";
import Logo from "./Logo";
import styles from "./AuthScreen.module.css";
```

Then find:

```tsx
        {mode === "sign-up" && <label className={styles.acknowledge}><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} required/><span>I understand this tool is unofficial and not affiliated with Queen’s University.</span></label>}
```

Replace it with:

```tsx
        {mode === "sign-up" && <label className={styles.acknowledge}><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} required/><span>I understand this tool is unofficial and not affiliated with Queen’s University, and I agree to the <Link href="/legal#terms">Terms of Service</Link> and <Link href="/legal#privacy">Privacy Policy</Link>.</span></label>}
```

- [ ] **Step 4: Add the navigation entry**

In `app/components/CardNav.tsx`, find:

```ts
const items: NavigationItem[] = [
  { label: "Scholarships", color: "#11335D", links: [{ label: "Find scholarships", href: "/scholarships" }, { label: "General answers", href: "/scholarship" }] },
  { label: "My progress", color: "#EEBD31", links: [{ label: "Scholarship matches", href: "/scholarships?view=matches" }, { label: "Needs review", href: "/scholarships?view=review" }] },
  { label: "Your profile", color: "#9D1939", links: [{ label: "Settings", href: "/settings" }, { label: "Saved", href: "/scholarships?view=saved" }, { label: "Why QScout", href: "/why-qscout" }] }
];
```

Replace it with:

```ts
const items: NavigationItem[] = [
  { label: "Scholarships", color: "#11335D", links: [{ label: "Find scholarships", href: "/scholarships" }, { label: "General answers", href: "/scholarship" }] },
  { label: "My progress", color: "#EEBD31", links: [{ label: "Scholarship matches", href: "/scholarships?view=matches" }, { label: "Needs review", href: "/scholarships?view=review" }] },
  { label: "Your profile", color: "#9D1939", links: [{ label: "Settings", href: "/settings" }, { label: "Saved", href: "/scholarships?view=saved" }, { label: "Why QScout", href: "/why-qscout" }, { label: "Terms & Privacy", href: "/legal" }] }
];
```

- [ ] **Step 5: Verify sign-up and navigation wiring**

With the dev server still running, open `http://localhost:<port>/` and confirm:
- The sign-up form's checkbox now reads "...and I agree to the Terms of Service and Privacy Policy." with both phrases as working links.
- Clicking "Terms of Service" navigates to `/legal` scrolled to the Terms section; clicking "Privacy Policy" navigates to `/legal` scrolled to the Privacy section.
- The checkbox is still required — attempting to submit the sign-up form with it unchecked is blocked by the browser's native validation (unchanged from before this task).
- Open the card navigation (hamburger menu) and confirm "Terms & Privacy" appears under "Your profile" and links to `/legal`.

- [ ] **Step 6: Full verification**

Run:
```bash
npm run build
npm run lint
git diff --check
```

Expected: clean build, no new lint errors, no whitespace errors.

- [ ] **Step 7: Commit**

```bash
git add app/legal/page.tsx app/components/AuthScreen.tsx app/components/CardNav.tsx
git commit -m "feat: add Terms of Service and Privacy Policy page"
```
