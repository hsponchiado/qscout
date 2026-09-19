# Account-scoped guided tour "seen" state

## Problem

The guided product tour (`app/components/ProductTour.tsx`) auto-starts once per browser on `/` (home) and `/scholarships`, tracked via `localStorage` keys `qscout-tour-seen-home` / `qscout-tour-seen-scholarships`. This flag is scoped to the browser, not the account. Deleting an account and creating a new one in the same browser does not clear `localStorage`, so the tour never auto-fires for the new account even though it has never seen it. Confirmed as the cause of the reported "Show me around doesn't work" behavior during testing (repeated delete/recreate of the same account in the same browser).

## Goal

Make "has this account seen the tour" the source of truth for signed-in users, so the tour reliably auto-starts once per **account** (fresh sign-up, or any account that hasn't seen it yet), on both `/` and `/scholarships`, regardless of what a shared browser's `localStorage` remembers from a previous account. Signed-out visitors to `/scholarships` keep today's browser-scoped `localStorage` behavior, since there's no account to tie the flag to.

## Data model

Two new columns on `profiles`, matching the existing `deadline_reminders_enabled` / `profile_nudge_emails_enabled` pattern in `supabase/schema.sql`:

```sql
alter table profiles add column if not exists tour_seen_home boolean not null default false;
alter table profiles add column if not exists tour_seen_scholarships boolean not null default false;
```

Same manual-migration caveat as every other `supabase/schema.sql` change in this repo: must be run against the live Supabase project's SQL editor. No RLS policy change needed — these columns live on the existing per-user `profiles` row, already covered by that table's `auth.uid()`-scoped policy (select/insert/update).

## `app/lib/profile.ts`

- `StudentProfile` gains `tourSeenHome?: boolean` and `tourSeenScholarships?: boolean`.
- `loadProfile` populates both from `data.tour_seen_home ?? false` / `data.tour_seen_scholarships ?? false` — no extra query, `loadProfile` already does `select("*")`.
- `saveProfile`'s upsert (used by onboarding and Settings) does **not** include these two fields. Settings' local profile object doesn't carry them, so if `saveProfile` wrote `tourSeenHome ?? false` on every save, a Settings edit after the tour was already seen would silently reset it back to `false` and the tour would incorrectly auto-fire again.
- New function, modeled on `setApplicationStatus` in `app/lib/saved-scholarships.ts` (a scoped single-column update against the same Supabase client, not a full-profile upsert):

```ts
export async function markTourSeen(userId: string, tour: "home" | "scholarships"): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const column = tour === "home" ? "tour_seen_home" : "tour_seen_scholarships";
  const { error } = await supabase.from("profiles").update({ [column]: true }).eq("id", userId);
  if (error) console.error("Failed to persist tour-seen state", error);
}
```

Unlike `saveAward`/`setApplicationStatus`, this swallows its own error (logs, doesn't throw) — it's called fire-and-forget from a UI transition with no error-display path, and the worst-case failure mode (tour auto-shows once more than ideal on a later visit) is harmless.

## `app/components/ProductTour.tsx`

Two new optional props, both `undefined`-safe so existing behavior is unchanged if omitted:

- `seenOverride?: boolean` — when defined, this is the authoritative "has this account seen the tour" signal, replacing the `localStorage` read for the auto-start decision. `true` skips auto-start (backfills nothing extra — `finish()` already keeps `localStorage` in sync going forward). `false` forces auto-start even if a stale `localStorage` entry (from a previous account in this browser) says "seen".
- `onSeenChange?: () => void` — invoked wherever `finish()` currently writes to `localStorage` (i.e., only when `markSeen` is true — preserves the existing "only mark seen if the spotlight actually showed" guard via `hasShownStepRef`), so the parent can persist the seen-state to the account.

Auto-start effect becomes:

```ts
useEffect(() => {
  if (!autoStart) return;
  if (seenOverride === true) return;
  if (seenOverride === false) { setActive(true); return; }
  try {
    if (!localStorage.getItem(storageKey)) setActive(true);
  } catch {
    // localStorage unavailable -- skip auto-start, "Show me around" still works
  }
}, [storageKey, autoStart, seenOverride]);
```

`finish()` gains one line calling `onSeenChange?.()` inside the existing `if (markSeen)` block, alongside the `localStorage.setItem`.

`localStorage` is kept as a write target even for signed-in users (harmless, and it's what already backs the signed-out fallback) — no need to special-case it away.

## `app/page.tsx` (home tour)

`profile` is always a fully resolved `StudentProfile` by the time `<ProductTour>` mounts here (either the object just built by `completeOnboarding`, or the result of `loadProfile(user.id)`) — no extra loading-state plumbing needed.

```tsx
<ProductTour
  steps={HOME_TOUR_STEPS}
  storageKey="qscout-tour-seen-home"
  seenOverride={profile.tourSeenHome ?? false}
  onSeenChange={() => markTourSeen(user.id, "home")}
/>
```

Right after fresh onboarding, `profile.tourSeenHome` is `undefined` (the client-built object from the onboarding form doesn't carry it) — `?? false` correctly treats a brand-new account as unseen, satisfying "tour fires right after onboarding."

## `app/scholarships/page.tsx` (scholarships tour)

This page is reachable signed-out, so it needs a three-way state: "not signed in" (keep `localStorage` fallback), "signed in, still loading the account flag" (wait — don't decide yet, to avoid flashing the tour open then immediately closing it), and "signed in, flag loaded" (use it).

New state:

```tsx
const [authChecked, setAuthChecked] = useState(false);
const [tourSeenScholarships, setTourSeenScholarships] = useState<boolean | null>(null); // null = signed out, or not yet loaded
```

`authChecked` is set to `true` in the existing `getUser().then(...)` callback (the one that already sets `userId`). The existing `loadProfile(userId)` effect (the one that merges into `context`) also sets `tourSeenScholarships` from `profile.tourSeenScholarships ?? false`; the effect's `if (!userId) return;` guard becomes `if (!userId) { setTourSeenScholarships(null); return; }` so signing out resets it.

```tsx
const tourReady = authChecked && (!userId || tourSeenScholarships !== null);

<ProductTour
  steps={SCHOLARSHIPS_TOUR_STEPS}
  storageKey="qscout-tour-seen-scholarships"
  autoStart={!hasHighlightParam && tourReady}
  seenOverride={userId ? tourSeenScholarships ?? undefined : undefined}
  onSeenChange={() => { if (userId) markTourSeen(userId, "scholarships"); }}
/>
```

`autoStart` flipping from `false` to `true` once `tourReady` resolves re-runs `ProductTour`'s existing mount effect (it already depends on `autoStart`), so the decision is simply deferred, not lost. The `?highlight=` suppression (`!hasHighlightParam`) is unchanged and composes with the new gate.

## Out of scope

- No change to tour content, steps, targeting, or the manual "Show me around" replay button (`restart()` is untouched — it always shows the tour immediately regardless of seen-state, as today).
- No retroactive backfill of `tour_seen_home`/`tour_seen_scholarships` for existing accounts — they default to `false`, so every existing account will see the tour once more on next visit. Accepted: this is a one-time, low-stakes replay of a dismissible tour, not worth a backfill script.
- Not making the tour non-skippable/mandatory — Escape/X/Done still end it early, matching current design; only the auto-start *trigger* is being fixed.

## Verification

- Manual: sign up with a fresh account → confirm tour auto-fires on `/` after onboarding, and again on `/scholarships` after navigating there (first visit only). Reload each page — tour does not reappear. Delete that account, create a new one in the *same browser* → confirm the tour auto-fires again for the new account on both pages (this is the regression test for the reported bug). Sign out, visit `/scholarships` as a guest → confirm the existing browser-scoped `localStorage` behavior still works.
- `npm run build` / `npm run lint` / `git diff --check` per this repo's standard pre-handoff checklist.
