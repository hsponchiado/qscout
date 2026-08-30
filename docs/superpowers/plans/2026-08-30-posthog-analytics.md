# PostHog Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add PostHog product analytics (autocapture + pageviews) to QScout, gated on an optional env var, with a matching privacy-policy disclosure.

**Architecture:** A single client component, `PostHogProvider`, initializes `posthog-js` once on mount and fires a `$pageview` capture on every Next.js App Router client-side navigation (autocapture's default pageview-on-load doesn't fire on client-side route changes). It wraps `{children}` in `app/layout.tsx`. If `NEXT_PUBLIC_POSTHOG_KEY` is unset, everything no-ops — no init call, no network request, no crash.

**Tech Stack:** Next.js 15 App Router, React 19, `posthog-js` (new dependency, client SDK only — no `posthog-node`).

## Global Constraints

- Only `posthog-js` may be added as a dependency — no `posthog-node`, no other analytics library.
- `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST` are both safe as `NEXT_PUBLIC_` (PostHog project API keys are write-only ingestion keys, meant to be public in client bundles — same category as this repo's existing Supabase anon key).
- `NEXT_PUBLIC_POSTHOG_HOST` defaults to `https://us.i.posthog.com` in code when unset — it must not be required in `.env.local`.
- No custom events, no `posthog.identify()`, no session recording, no consent banner — out of scope per the approved spec (`docs/superpowers/specs/2026-08-30-posthog-analytics-design.md`).
- `person_profiles: "identified_only"` must be passed to `posthog.init` (PostHog's recommended default when `identify()` is never called — avoids creating a full person profile per anonymous visitor).

---

### Task 1: PostHog client integration, env vars, and docs

**Files:**
- Modify: `package.json`, `package-lock.json` (via `npm install posthog-js`)
- Create: `app/components/PostHogProvider.tsx`
- Modify: `app/layout.tsx`
- Modify: `.env.example`
- Modify: `CLAUDE.md` (lines 54-67, the "Local setup" env var section)
- Modify: `app/legal/page.tsx` (privacy policy disclosure)

**Interfaces:**
- Produces: `PostHogProvider` — a React component with signature `({ children }: { children: React.ReactNode }) => JSX.Element`, exported from `app/components/PostHogProvider.tsx` as a named export `PostHogProvider`. Nothing later in this plan consumes it beyond this task's own `layout.tsx` mount — this is the only task.

- [ ] **Step 1: Install the dependency**

Run: `npm install posthog-js`

This adds `posthog-js` to `dependencies` in `package.json` and updates `package-lock.json`. No test to run for this step — it's a package install.

- [ ] **Step 2: Create `app/components/PostHogProvider.tsx`**

Write this exact file:

```tsx
"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import posthog from "posthog-js";

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

function PageviewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!POSTHOG_KEY) return;
    const url = searchParams.size ? `${pathname}?${searchParams}` : pathname;
    posthog.capture("$pageview", { $current_url: url });
  }, [pathname, searchParams]);

  return null;
}

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (!POSTHOG_KEY || posthog.__loaded) return;
    posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      capture_pageview: false,
      person_profiles: "identified_only"
    });
  }, []);

  return <>
    {children}
    {POSTHOG_KEY && <Suspense fallback={null}><PageviewTracker /></Suspense>}
  </>;
}
```

Why `capture_pageview: false` plus a manual `$pageview` capture: PostHog's autocapture only fires a pageview on the initial full page load. Next.js App Router navigation between routes doesn't reload the page, so without this, every navigation after the first would go untracked. `useSearchParams` requires a `Suspense` boundary in the App Router — that's why `PageviewTracker` is a separate component wrapped in `<Suspense>`, not inlined into `PostHogProvider` directly.

- [ ] **Step 3: Mount `PostHogProvider` in `app/layout.tsx`**

Current file (`app/layout.tsx`):

```tsx
import type { Metadata } from "next";
import "./globals.css";
import "./navigation-layout.css";
import { ThemeToggle } from "./components/ThemeToggle";
import { ChatAssistant } from "./components/ChatAssistant";

export const metadata: Metadata = {
  title: "QScout",
  description: "A personalized scholarship and bursary finder for Queen's students.",
  icons: { icon: "/qscout-icon.png" }
};

const themeInitScript = `try{if(localStorage.getItem("qscout-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /></head>
    <body>
      {children}
      <ThemeToggle />
      <ChatAssistant />
    </body>
  </html>;
}
```

Replace it with:

```tsx
import type { Metadata } from "next";
import "./globals.css";
import "./navigation-layout.css";
import { ThemeToggle } from "./components/ThemeToggle";
import { ChatAssistant } from "./components/ChatAssistant";
import { PostHogProvider } from "./components/PostHogProvider";

export const metadata: Metadata = {
  title: "QScout",
  description: "A personalized scholarship and bursary finder for Queen's students.",
  icons: { icon: "/qscout-icon.png" }
};

const themeInitScript = `try{if(localStorage.getItem("qscout-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /></head>
    <body>
      <PostHogProvider>
        {children}
        <ThemeToggle />
        <ChatAssistant />
      </PostHogProvider>
    </body>
  </html>;
}
```

Only two changes: the new import line, and wrapping the three existing children in `<PostHogProvider>...</PostHogProvider>`. Nothing else in the file changes.

- [ ] **Step 4: Add the env vars to `.env.example`**

Current `.env.example` ends with:

```
GEMINI_API_KEY=
GEMINI_MODEL=
```

Append two new lines after them:

```
NEXT_PUBLIC_POSTHOG_KEY=
NEXT_PUBLIC_POSTHOG_HOST=
```

- [ ] **Step 5: Update `CLAUDE.md`'s "Local setup" env var section**

This is the current text at lines 61 and 67 of `CLAUDE.md` (in the repo root, not `.env.example`):

Line 61 currently reads:
```
The base app runs with just those two. Additional features need their own variables, all server-only (see `.env.example` for the full list):
```
Replace with:
```
The base app runs with just those two. Additional features need their own variables (see `.env.example` for the full list):
```
(Only change: removed "all server-only", which is no longer true once `NEXT_PUBLIC_POSTHOG_KEY`/`NEXT_PUBLIC_POSTHOG_HOST` exist below.)

After the existing bullet list (which ends with the `GEMINI_API_KEY`, `GEMINI_MODEL` line), add one new bullet:

```
- `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` — PostHog product analytics (`app/components/PostHogProvider.tsx`), mounted globally in `app/layout.tsx`. Both are safe as `NEXT_PUBLIC_` — a PostHog project API key is a write-only ingestion key, meant to be public in client bundles. `NEXT_PUBLIC_POSTHOG_HOST` defaults to `https://us.i.posthog.com` in code if unset. If `NEXT_PUBLIC_POSTHOG_KEY` is not set, analytics silently no-ops — no init call, no network request.
```

Then the line currently reading (originally line 67):
```
Never commit `.env.local`, secret keys, service-role keys, SMTP credentials, or passwords. Only the browser-safe Supabase publishable/anon key belongs in a `NEXT_PUBLIC_` variable.
```
Replace with:
```
Never commit `.env.local`, secret keys, service-role keys, SMTP credentials, or passwords. Only browser-safe keys — the Supabase publishable/anon key and the PostHog project API key — belong in a `NEXT_PUBLIC_` variable.
```

- [ ] **Step 6: Add the privacy policy disclosure to `app/legal/page.tsx`**

Find this existing paragraph (the "Who QScout shares data with" section):

```tsx
        <div className="why-qscout-section">
          <h3>Who QScout shares data with</h3>
          <p>QScout uses a small number of service providers, and shares only what each one needs to do its job: Supabase for authentication and database storage (access is restricted to your own account via Row Level Security); Resend for delivering your sign-up confirmation code, deadline reminder emails, and the weekly nudge email; Google Gemini for the optional chat assistant — only if you use it: the messages you type into the chat, plus a limited set of profile fields (your name, program, year, study stage, academic standing, funding amount, application effort, interests, skills, and funding-route preferences). QScout itself never includes your residency, financial need, or eligibility-group answers in what it sends to Gemini — but anything you type into the chat is sent as-is, so avoid volunteering sensitive details there. Vercel hosts the application itself. QScout does not sell your data or share it with anyone else.</p>
        </div>
```

Replace the sentence `Vercel hosts the application itself.` with two sentences — `Vercel hosts the application itself. PostHog collects product analytics (page views and interactions) to help improve QScout — no scholarship-profile fields are sent to it.` — so the full paragraph becomes:

```tsx
        <div className="why-qscout-section">
          <h3>Who QScout shares data with</h3>
          <p>QScout uses a small number of service providers, and shares only what each one needs to do its job: Supabase for authentication and database storage (access is restricted to your own account via Row Level Security); Resend for delivering your sign-up confirmation code, deadline reminder emails, and the weekly nudge email; Google Gemini for the optional chat assistant — only if you use it: the messages you type into the chat, plus a limited set of profile fields (your name, program, year, study stage, academic standing, funding amount, application effort, interests, skills, and funding-route preferences). QScout itself never includes your residency, financial need, or eligibility-group answers in what it sends to Gemini — but anything you type into the chat is sent as-is, so avoid volunteering sensitive details there. Vercel hosts the application itself. PostHog collects product analytics (page views and interactions) to help improve QScout — no scholarship-profile fields are sent to it. QScout does not sell your data or share it with anyone else.</p>
        </div>
```

- [ ] **Step 7: Build and lint**

Run: `npm run build`
Expected: succeeds, no type errors. `PostHogProvider`'s use of `posthog.__loaded` (an internal but publicly-typed property on the `posthog-js` singleton used to guard against double-init in React 18+ Strict Mode's double-effect-invocation in development) must type-check without a cast — if it doesn't, use `if (!POSTHOG_KEY) return; posthog.init(...)` without the `__loaded` guard instead, and rely on the fact that `posthog.init` itself is idempotent (calling it twice with the same key is safe — this is documented `posthog-js` behavior).

Run: `npm run lint`
Expected: the same 7 pre-existing warnings this repo already has (see `CLAUDE.md`'s "Verification before handing off a change" section for context), 0 new warnings or errors.

- [ ] **Step 8: Manual verification**

1. Confirm `.env.local` has a real `NEXT_PUBLIC_POSTHOG_KEY` set (the user already added this).
2. Run `npm run dev`, open the app in a browser.
3. In the PostHog project dashboard, open Activity → Live events (or Events). Confirm a `$pageview` event appears, and that autocaptured click events appear when clicking around the app.
4. Click a client-side link (e.g. from `/` to `/scholarships`) without a full page reload. Confirm a new `$pageview` event fires in PostHog for the new path.
5. Temporarily comment out or remove `NEXT_PUBLIC_POSTHOG_KEY` from `.env.local`, restart `npm run dev`. Confirm the app works normally and the browser's Network tab shows no requests to the PostHog host. Restore the key afterward.
6. Open `/legal` and confirm the new PostHog sentence renders in the "Who QScout shares data with" paragraph.

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json app/components/PostHogProvider.tsx app/layout.tsx .env.example CLAUDE.md app/legal/page.tsx
git commit -m "Add PostHog product analytics"
```
