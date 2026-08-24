# Add a combined Terms of Service & Privacy Policy page

## Problem

QScout has no Terms of Service or Privacy Policy anywhere in the product, despite collecting real personal data (account credentials, profile fields including residency, financial need, and eligibility-group/identity answers) and routing some of it through three third parties (Supabase, Resend, Google Gemini). QScout also already carries an explicit "not affiliated with Queen's University" / "guidance, not a final decision" positioning (CLAUDE.md's Product purpose and principle #1/#6) that currently lives only as in-app copy on `/why-qscout`, not as a durable legal document. A privacy policy is expected for any site handling personal data (and required in practice under Canada's PIPEDA, since QScout's audience and likely operating location are both Ontario); a terms-of-service page is the natural place to put QScout's existing liability/accuracy disclaimers on firmer footing.

**Not legal advice:** this page's content is written to accurately describe what QScout actually does, but it is not reviewed by a lawyer. The operator should have it reviewed before treating it as legally binding, particularly given the sensitive data categories involved (financial need, disability, Indigenous/racialized identity, residency/citizenship).

## Scope

**In scope:**
- One new route, `/legal`, containing both a Privacy Policy section and a Terms of Service section, each independently linkable via anchor id (`#privacy`, `#terms`).
- Updating the existing required sign-up acknowledgement checkbox (`app/components/AuthScreen.tsx`) to also link to and require agreeing to this page.
- Adding a "Terms & Privacy" link to `CardNav`'s existing "Your profile" category.

**Out of scope:**
- Cookie-consent banners or tracking-preference UI (QScout does not use analytics/tracking cookies beyond what Supabase Auth itself requires to function, per the existing codebase — no separate consent mechanism is being introduced).
- Any change to what data QScout actually collects or how it's used — this page documents existing behavior, it does not change it.
- A dedicated account-deletion self-service flow beyond what already exists (Settings' sign-out and the profile edit form) — the Privacy Policy states a deletion right fulfilled via the contact email, since no self-service "delete my account" button currently exists in the product.
- Versioned/historical display of policy changes — a single "Last updated" date is sufficient for this scope.

## Design

### Routing and structure

New file `app/legal/page.tsx`, following the exact structural pattern of `app/why-qscout/page.tsx`: a client component, no auth required, blue `SilkBackground`, a "Back to QScout" link + `Logo` header, a hero section, then a card containing labeled sections. Reuses the `why-qscout-*` CSS class names directly (`why-qscout-page`, `why-qscout-top`, `why-qscout-back`, `why-qscout-hero`, `why-qscout-card`, `why-qscout-section`) — no new CSS is introduced, since the visual shape is identical to an existing page.

Two `<section>` blocks inside the card, each with an `id` attribute for anchor linking (`id="privacy"`, `id="terms"`), each containing multiple `why-qscout-section` subsections with their own `<h3>`/`<p>` pairs, matching `why-qscout`'s existing internal structure.

A single "Last updated: [date of implementation]" line appears once near the top of the page, above both sections (both sections change together, so one shared date is sufficient — no need for two separate dates).

### Page content

**Hero:**
> ABOUT QSCOUT (eyebrow, matching `why-qscout`'s pattern) → **Legal** (h1) → "Terms of Service and Privacy Policy for QScout." (subtitle)
>
> Last updated: August 23, 2026

**Section: Privacy Policy** (`id="privacy"`)

- **Who operates QScout**: "QScout is operated by Henrique, an individual developer. QScout is not affiliated with, endorsed by, or operated by Queen's University."
- **What QScout collects**: "When you create an account, QScout stores your account email and password (via Supabase Auth), and the profile information you provide: your name, program, year, study stage, academic standing, financial need, residency, eligibility groups, preferred funding amount, acceptable application effort, career interests, skills, and excluded scholarship types. QScout also stores which scholarships you've saved, their application status, and your notification preferences (deadline reminders and the weekly quick-wins email)."
- **What stays on your device**: "Your individual answers to scholarship-specific eligibility questions are stored only on your own device (browser local storage), never sent to QScout's servers, and are cleared automatically when you sign out. They are not synchronized across devices."
- **Who QScout shares data with**: "QScout uses a small number of service providers, and shares only what each one needs to do its job: **Supabase** for authentication and database storage (access is restricted to your own account via Row Level Security); **Resend** for delivering your sign-up confirmation code, deadline reminder emails, and the weekly nudge email; **Google Gemini** for the optional chat assistant — only if you use it, and only a limited set of fields (your name, program, year, study stage, academic standing, funding amount, application effort, interests, skills, and excluded types). Your residency, financial need, and eligibility-group answers are never sent to Gemini, enforced directly in QScout's code. **Vercel** hosts the application itself. QScout does not sell your data or share it with anyone else."
- **Sensitive information**: "Residency, financial need, and eligibility-group (identity) questions are optional wherever QScout's matching logic allows it, and your answers to them are never shown publicly or to other users."
- **Your rights**: "You can update most of your information yourself in Settings. To access, correct, or delete your account data, email qscout@sponch.dev — account data is deleted within 30 days of a verified request."
- **Governing law**: "This policy is governed by the laws of Ontario, Canada, and Canada's Personal Information Protection and Electronic Documents Act (PIPEDA)."
- **Contact**: "Questions about this policy: qscout@sponch.dev."

**Section: Terms of Service** (`id="terms"`)

- **What QScout is**: "QScout is a scholarship discovery and eligibility assistant built for Queen's University students. QScout is not affiliated with, endorsed by, or operated by Queen's University."
- **Guidance, not a decision**: "Eligibility results shown in QScout are guidance to help you narrow down scholarships worth investigating — they are not a final award decision. The official scholarship description published by Queen's, and Queen's itself, are always the authoritative source. QScout does not guarantee that any listed award is currently open, unchanged from its published source, or accurately summarized."
- **No warranty**: "QScout is provided \"as is,\" without warranty of any kind. QScout is not liable for missed deadlines, denied applications, or any decision made based on information shown in QScout."
- **Your account**: "You must provide accurate information and keep your account credentials secure. Each person may hold one account. You must be eligible to attend or be attending post-secondary study to use QScout's core features."
- **Acceptable use**: "Do not scrape, automate, or abuse QScout's services, misuse the chat assistant, or attempt to circumvent its access controls."
- **Ending your account**: "QScout may suspend or terminate an account that violates these terms. You may stop using QScout and delete your account at any time by contacting qscout@sponch.dev."
- **Changes to these terms**: "These terms may be updated from time to time; the \"Last updated\" date above reflects the most recent change. Continuing to use QScout after a change means you accept the updated terms."
- **Governing law**: "These terms are governed by the laws of Ontario, Canada."
- **Contact**: "Questions about these terms: qscout@sponch.dev."

### UI wiring

**`app/components/AuthScreen.tsx`** — the existing required sign-up acknowledgement checkbox:

```tsx
{mode === "sign-up" && <label className={styles.acknowledge}><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} required/><span>I understand this tool is unofficial and not affiliated with Queen’s University, and I agree to the <Link href="/legal#terms">Terms of Service</Link> and <Link href="/legal#privacy">Privacy Policy</Link>.</span></label>}
```

(Requires importing `Link` from `next/link` in `AuthScreen.tsx` if not already imported — to be confirmed against the file's current imports when writing the implementation plan.)

**`app/components/CardNav.tsx`** — add one entry to the existing "Your profile" category's `links` array, alongside `Settings`, `Saved`, and `Why QScout`:

```ts
{ label: "Terms & Privacy", href: "/legal" }
```

## Edge cases

- **Anchor navigation to a specific section** (`/legal#terms` or `/legal#privacy`): standard browser anchor-scroll behavior via the `id` attributes on each `<section>` — no custom scroll-handling code needed, matching how the rest of the app relies on native browser behavior for anchors.
- **A user who already has an account created before this page existed**: not required to retroactively "re-agree" — the checkbox only gates new sign-ups, matching how the existing "unofficial tool" checkbox already only appears for `mode === "sign-up"`, never for sign-in.
- **The "Last updated" date**: a literal string set at implementation time, not computed — matches this repo's existing convention of literal, human-maintained content rather than build-time timestamps.

## Testing / verification

This is a content/routing change with no matching-logic, persistence, or auth-flow changes — no new `scripts/check-*.mts` script is warranted (matches this repo's convention of reserving those for matching/parsing/persistence logic, not static content pages).

Verification:
- `npm run build`, `npm run lint`, `git diff --check`.
- Manually: visit `/legal` directly, confirm both sections render with correct content; visit `/legal#privacy` and `/legal#terms` and confirm the browser scrolls to the right section; go through sign-up, confirm the checkbox is required, confirm both new links open `/legal` at the correct anchor in a new context (or same tab, matching existing `Link` behavior elsewhere in `AuthScreen.tsx`) without losing in-progress sign-up form state; confirm "Terms & Privacy" appears in `CardNav`'s "Your profile" category and links to `/legal`; check both desktop and mobile layouts (matching CLAUDE.md's standard verification checklist item 11).
