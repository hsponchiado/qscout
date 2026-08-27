# Signed-out scholarship teaser

## Problem

A first-time visitor to `/` who isn't signed in hits `<AuthScreen />` immediately (`app/page.tsx`: `if (!user) return <AuthScreen />;`) — a bare sign-up form with no sense of what's actually in the catalogue or why it's worth handing over an email and password. There's no interaction, no preview of value, nothing to look at before being asked to commit.

## Scope

**In scope:** a new interstitial screen, shown to every signed-out visitor before the sign-up/sign-in form, that lets them swipe through a handful of real, live scholarship listings (title, one published sentence, and a dollar value only when the source actually states one) with no personalization and no eligibility matching. Ends in a primary "Create an account to continue" CTA and a secondary "Already have an account? Sign in" link, both of which hand off to the existing `AuthScreen`.

**Out of scope:**
- Any real matching/eligibility logic, or anything that reads as a personalized recommendation — this stays a public browse, not a preview of the actual product.
- Outbound links to Queen's official pages from this screen — the point is to move the visitor toward creating an account, not off the site.
- A "seen once" localStorage flag — every signed-out visit shows the teaser (see Design → CTA below for why this doesn't add friction for returning users).
- Any change to the signed-in dashboard, `/scholarships`, or `/eligibility` — this only touches the signed-out entry point.
- A carousel dependency — built with plain pointer/touch events and CSS, matching how this codebase already hand-rolls its other interactive UI (`ProductTour`, the chat assistant's focus trap) rather than reaching for a library.

## Design

### Data

On mount, fetch `/api/scholarships` (the same public, unauthenticated endpoint `/scholarships` already uses) and combine its live awards with the 6 static entries in `app/lib/scholarships-data.ts`. Normalize both into one shared shape:

```ts
type TeaserCard = { title: string; blurb: string; value?: string };
```

- **Static awards:** `title`, `summary` → `blurb`, `value` → `value` (already curated, always present).
- **Live awards:** `title`, first sentence from `catalogueRequirementSentences(award)` (existing helper in `app/lib/catalogue-matching.ts`, already used by `/scholarships` — no new text-extraction logic) → `blurb`. No `value` — live awards don't carry a reliably parsed dollar figure, and CLAUDE.md's #1 principle is never inventing one. Omit the field rather than guess or reuse "Amount varies" dressed up as data.

From the combined pool, pick a **random 6–8** on each page load (`Math.random`-based shuffle, no seed — repeat visitors see variety). If the live fetch fails (matches the existing "catalogue unavailable" fallback pattern in `/scholarships`), fall back to the 6 static entries alone rather than blocking the screen.

### Component

New file `app/components/ScholarshipTeaser.tsx` (client component) + `ScholarshipTeaser.module.css`, styled as its own `grainient`-backed card shell matching `AuthScreen.module.css`'s existing look (same brand logo placement, eyebrow text, card surface) so the hand-off between the two screens feels like one continuous flow rather than two different apps.

`app/page.tsx` changes:
```ts
if (!user) return <ScholarshipTeaser onContinue={() => setAuthMode("sign-up")} onSignIn={() => setAuthMode("sign-in")} />;
```
using a new local state (`authMode: "teaser" | "sign-up" | "sign-in"`, default `"teaser"`) so clicking through renders `<AuthScreen initialMode={authMode} />`. This requires `AuthScreen` to accept an optional `initialMode` prop (defaults to `"sign-up"`, its current hardcoded behavior) instead of always initializing its own `mode` state to `"sign-up"` — the only change needed in that file.

### Card content & rendering

Each card shows: title (bold, card heading style), the one blurb sentence, and the value badge when present — visually similar to the existing scholarship cards on `/scholarships` (`scholarship-match-card` styling) but with no status pill, no save button, no "View official page" link, and no eligibility checklist. This is deliberately a stripped-down, read-only preview.

### Interaction

A single-card carousel, one `TeaserCard` visible at a time:
- **Drag/swipe:** pointer-event-based drag (`onPointerDown`/`onPointerMove`/`onPointerUp`) that translates the current card horizontally and commits to the next/previous card past a distance threshold, snapping back otherwise — the same category of interaction as `ProductTour`'s existing hand-rolled DOM measurement, no new dependency.
- **Arrow buttons:** left/right controls for click/keyboard users, always visible regardless of drag support.
- **Dot indicators:** below the card, showing position and total count, clickable to jump directly to a card.
- **Keyboard:** left/right arrow keys move the carousel when it has focus, matching the keyboard-accessible-controls convention already required by CLAUDE.md's coding conventions.
- **`prefers-reduced-motion: reduce`:** no drag/momentum animation — arrow and dot clicks instantly swap the visible card, no transition.

The CTA and sign-in link sit below the carousel and are visible from the moment the screen loads — reaching the last card is not required to continue, matching your answer that this shouldn't gate access.

### CTA & returning visitors

Every signed-out visit to `/` shows the teaser, including a user who just signed out. This does not add real friction because the "Already have an account? Sign in" link is always visible alongside the primary CTA, exactly mirroring the escape hatch `AuthScreen` already provides today (`{mode === "sign-up" ? "Already have an account?" : "New to QScout?"} <button>`) — a returning user is never more than one click from the sign-in form.

### Honesty guardrails (from CLAUDE.md's product principles)

- No dollar value is shown unless the source actually publishes one (see Data above).
- No card implies eligibility, personalization, or a match — no status pills, no "this fits you" language. Copy stays factual: what the award is, one published detail.
- No outbound links — nothing here is presented as the final authoritative source, matching the existing rule that official links only appear for actual matches inside the real product.

## Edge cases

- **`/api/scholarships` fails or is slow:** render the carousel immediately from the 6 static entries alone; if the live fetch later succeeds, reshuffle the random 6–8 selection from the combined pool. Never block the screen waiting on the network call.
- **Fewer than 6–8 combined awards available** (e.g. live fetch failed and only the 6 static ones exist): show whatever the combined pool has, don't pad or repeat cards.
- **Supabase not configured** (`getSupabaseClient()` returns `null`, the existing `!configured` branch in `AuthScreen`): the teaser itself doesn't depend on Supabase, so it still renders; only the eventual `AuthScreen` hand-off shows the existing "Supabase needs to be connected first" message.
- **JavaScript pointer events unsupported / touch-only quirks:** arrow buttons and dot indicators are the accessible baseline; drag is progressive enhancement on top.

## Testing

No new `scripts/check-*.mts` — this is presentation/interaction logic over already-validated data (the catalogue fetch and `catalogueRequirementSentences` are both already covered by existing checks), not new matching or parsing logic. `npm run build` / `npm run lint` / `git diff --check` confirm it compiles and lints cleanly. Manual verification (documented in the plan) covers: a signed-out visit shows the teaser before any form; swipe, arrow, dot, and keyboard navigation all move the carousel; the primary CTA and sign-in link both correctly hand off to `AuthScreen` in the right mode; a fresh sign-up still ends up on Onboarding afterward exactly as it does today; reduced-motion disables drag animation; and the screen still renders correctly if `/api/scholarships` is made to fail (e.g. via devtools network throttling/blocking).
