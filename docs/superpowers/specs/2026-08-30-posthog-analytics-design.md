# PostHog analytics

## Problem

QScout has no product analytics. The user wants to see basic usage (page views, clicks) via PostHog.

## Scope

**In scope:**
- `posthog-js` client SDK, initialized once, globally.
- Autocapture (PostHog's default click/interaction tracking).
- Pageview tracking that correctly fires on Next.js App Router client-side navigation (autocapture's default pageview-on-load misses this).
- Env-var-gated: if no key is configured, analytics silently no-ops.
- A short PostHog disclosure added to `/legal`'s Privacy Policy.

**Out of scope (explicit, this round):**
- Custom events (sign-up, save-scholarship, chat-message-sent, etc.).
- Server-side tracking (`posthog-node`).
- Session recording.
- A cookie-consent banner.
- `posthog.identify()` linking events to a Supabase user id.

Any of these are cheap follow-ups once basic analytics is live and the user decides they want more.

## Design

### Dependency

`posthog-js` only — the standard, maintained client SDK. Hand-rolling capture-API calls would mean reimplementing autocapture, batching, and retry logic that the SDK already provides for free.

### `app/components/PostHogProvider.tsx`

New client component (`"use client"`):

```ts
"use client";

import { useEffect, Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import posthog from "posthog-js";

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

function PageviewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  useEffect(() => {
    if (!KEY) return;
    const url = searchParams.size ? `${pathname}?${searchParams}` : pathname;
    posthog.capture("$pageview", { $current_url: url });
  }, [pathname, searchParams]);
  return null;
}

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (!KEY || posthog.__loaded) return;
    posthog.init(KEY, { api_host: HOST, capture_pageview: false, person_profiles: "identified_only" });
  }, []);
  return <>{children}{KEY && <Suspense fallback={null}><PageviewTracker /></Suspense>}</>;
}
```

`useSearchParams` requires a `Suspense` boundary in the App Router (a Next.js constraint, not a design choice) — the whole point of `PageviewTracker` being a separate inner component. `person_profiles: "identified_only"` is PostHog's recommended default when `identify()` is never called (out of scope here) — it avoids creating a full person profile for every anonymous visitor, which is the billing-relevant unit on PostHog's free tier.

### Mounting

`app/layout.tsx` wraps `{children}` in `<PostHogProvider>`:

```tsx
<body>
  <PostHogProvider>
    {children}
    <ThemeToggle />
    <ChatAssistant />
  </PostHogProvider>
</body>
```

### Env vars

Added to `.env.example`:
```
NEXT_PUBLIC_POSTHOG_KEY=
NEXT_PUBLIC_POSTHOG_HOST=
```
Both are safe as `NEXT_PUBLIC_` — a PostHog project API key is a write-only ingestion key, meant to be public in client bundles (this is PostHog's own documented model, same category as Supabase's anon key already in this repo). `NEXT_PUBLIC_POSTHOG_HOST` defaults to `https://us.i.posthog.com` in code if unset, so it's optional in `.env.local` for the common case.

CLAUDE.md's env var list gets a line documenting both vars and pointing at `PostHogProvider.tsx`.

### Privacy policy

One new sentence in `/legal`'s "Who QScout shares data with" section, alongside the existing Supabase/Resend/Gemini/Vercel list:

> PostHog for product analytics (page views and interactions) — no scholarship-profile fields are sent to it.

### Testing

No pure logic to unit-test here (this is a thin init + effect, not a pure function) — consistent with how this repo skips a `scripts/check-*.mts` for similarly thin wiring (e.g. `ThemeToggle`). Verified manually instead (see below).

## Manual verification

1. Add a real PostHog key to `.env.local`, run `npm run dev`.
2. Open the app, check PostHog's "Activity" / "Live events" view — confirm a `$pageview` event and autocaptured clicks appear.
3. Navigate client-side between routes (e.g. `/` → `/scholarships`) without a full reload — confirm a new `$pageview` fires for each.
4. Remove the key from `.env.local`, restart, confirm the app works normally and the browser network tab shows no requests to PostHog's host.
5. Confirm `/legal` renders the new disclosure sentence.
