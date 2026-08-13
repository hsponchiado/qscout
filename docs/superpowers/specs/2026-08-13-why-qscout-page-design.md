# "Why QScout" page, replacing the nav Sign out button

## Problem

The persistent CTA slot in the site nav (`CardNav`'s topbar, `app/components/CardNav.tsx:54`) is currently a "Sign out" button — a destructive, rarely-used action given permanent, one-click, always-visible real estate on every page. Meanwhile QScout has no page that explains what it is, that it isn't an official Queen's product, or how its matching works — context a student may reasonably want before trusting it with their academic details. Sign-out is a settings-level action and belongs on `/settings`, not in the primary nav.

## Scope

**In scope:**
- A new page at `/why-qscout` explaining what QScout is, using only language already established in this project's own CLAUDE.md (no new claims).
- Swap the nav's CTA button from "Sign out" (calling `onSignOut`) to a link to `/why-qscout`.
- Remove the `onSignOut` prop and its plumbing from `CardNav` and `app/page.tsx`.
- Add a "Sign out" action to `/settings`, using the same `supabase.auth.signOut()` call currently in `app/page.tsx:255-257`.

**Out of scope:**
- Linking `/why-qscout` from the pre-login `AuthScreen` — not requested; `CardNav` (and therefore this new link) only renders for already-authenticated users today, same as the button it replaces. Worth a follow-up suggestion, not part of this change.
- Any redesign of the settings page layout beyond adding one new section.
- New copy/claims not already present in CLAUDE.md's Product Purpose and Principles sections.

## Design

### `/why-qscout` page

New route `app/why-qscout/page.tsx`, following the existing page shell pattern (`Logo`, a back link to `/`, a `SilkBackground` — reusing the blue `#11335D` used on `/scholarships`, since this is a general-information page, not the eligibility flow's red). Content is organized into a few short sections, sourced directly from CLAUDE.md:

- **What QScout is** — a scholarship discovery and eligibility assistant built specifically for Queen's University students; helps discover scholarships/bursaries/awards, narrow the catalogue using onboarding answers, understand requirements without leaving QScout, and continue to the official Queen's page once a likely match is found.
- **Not an official Queen's product** — QScout is not affiliated with, endorsed by, or operated by Queen's University; "Built for Queen's students" describes who it's for, not official status.
- **How matching works** — matching is deterministic and rules-based (program, year, academic standing, financial need, residency, and other profile answers), not AI-generated; strong matches are distinguished from awards that still need review; the official scholarship description and awarding institution always remain authoritative, and eligibility results are guidance, not a final award decision.
- **Your answers, your control** — identity, residency, financial-need, and similar sensitive answers stay optional where possible and are never exposed publicly (from Product Principle 7).

### Nav swap

`app/components/CardNav.tsx`:
- `CardNav`'s props change from `{ onSignOut: () => Promise<void> }` to no props (or the function signature is simply dropped — nothing else in the component needs external state).
- Line 54's button becomes `<a className={styles.cta} href="/why-qscout">Why QScout</a>` — a plain anchor, matching how the card links in the same file (line 59) already navigate, rather than introducing a new `next/link` import into this file. Same slot, same styling class, new destination and label.

`app/page.tsx`:
- Remove the local `signOut` function (lines 255-257) and the `onSignOut={signOut}` prop passed to `<CardNav />` (line 268) — this logic moves to `/settings` instead (see below), not left duplicated in both places.

### Settings sign-out

`app/settings/page.tsx` gets one new section appended after the existing profile sections (after the "Anything you don't want to see?" exclusions field, before the sticky `settings-footer` save bar): a small "Account" section with a single "Sign out" button, calling `supabase.auth.signOut()` directly (via `getSupabaseClient()`, the same helper the page already imports and uses) and redirecting to `/` afterward (matching the pattern `app/page.tsx`'s current `signOut` already follows implicitly — signing out triggers `onAuthStateChange`, which the home page already listens for). Styled as a secondary/lower-emphasis action distinct from the primary "Save changes" button, since it's a different kind of action (session control, not a form submission) and shouldn't visually compete with it.

## Testing / verification

- `npx tsc --noEmit -p .` — confirm clean compile.
- Manually load `/why-qscout` directly and confirm it renders the four sections above with no missing/placeholder text.
- Click the nav's CTA button from any authenticated page and confirm it navigates to `/why-qscout` (not signing the user out).
- On `/settings`, click "Sign out" and confirm the session actually ends (redirected to the signed-out `AuthScreen`).
- Confirm the "Save changes" button and its existing save flow are unaffected by the new Account section.
