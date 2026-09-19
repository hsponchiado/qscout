# Deadline reminder emails design

## Problem

QScout's Saved tab already sorts saved scholarships by deadline (`app/lib/saved-scholarships.ts`, `deadlineSortKey` in `app/lib/deadline.ts`), but nothing ever notifies a student as a deadline approaches — they only find out by opening the app. CLAUDE.md already names this as unfinished: "email notifications and deadline reminders are not yet a complete production system."

This is now buildable: `app/lib/deadline.ts` covers ~41% of the live catalogue (63/154 awards) with `extractDeadline()`, and `resolveDeadlineDate()` (added specifically as prep for this feature) turns an extracted "Month Day" string into a real upcoming calendar `Date`.

## Scope

**In scope:**
- A daily scheduled job (Vercel Cron) that finds saved awards whose deadline is 7 or fewer days away and emails the student once, via Resend.
- Two additive schema columns: `saved_scholarships.reminder_sent_at` (send-once tracking) and `profiles.deadline_reminders_enabled` (account-wide opt-out, defaults to on).
- A Settings toggle for `deadline_reminders_enabled`.
- Reuses the existing `/api/scholarships` route (and its 1-day cache) to resolve a saved row's `award_id` back to real award data — no new data store.

**Out of scope:**
- Reminders for `award_kind: "static"` saved awards. Static awards (`app/lib/scholarships-data.ts`) have no deadline field and no description text to extract one from — `staticLooksEligible`/`ScholarshipDefinition` carry no date information at all. Only `award_kind: "catalogue"` rows can ever qualify.
- Re-arming a reminder for a recurring future cycle of the same award. One reminder ever per saved award for v1, per explicit decision — `reminder_sent_at` is set once and never cleared.
- Multiple reminder stages (e.g. 14-day + 3-day). One reminder, 7 days out (or on first check thereafter — see "Reminder window" below).
- A digest/bundle of multiple deadlines in one email. Each qualifying saved award gets its own email.
- Any change to how the Saved tab itself sorts or displays deadlines — that already works (`deadlineSortKey`) and isn't touched here.
- Actually sending production email. `RESEND_API_KEY` sending to real `@queensu.ca` addresses requires a domain verified with Resend, which does not exist yet. This spec produces working code against that eventual domain; verifying a domain is an external prerequisite outside this project.
- Any UI change beyond the one Settings toggle. No "days left" badge on cards, no in-app notification center.

## Design

### Schema changes

In `supabase/schema.sql`, following the file's existing `alter table ... add column if not exists` style used for every other incremental `profiles`/`saved_scholarships` addition:

```sql
alter table saved_scholarships add column if not exists reminder_sent_at timestamptz;
alter table profiles add column if not exists deadline_reminders_enabled boolean not null default true;
```

`reminder_sent_at` is null until a reminder is sent for that specific saved row, then set once and never cleared — this is the entire "don't resend" mechanism. `deadline_reminders_enabled` defaults `true` so existing and new profiles are opted in without a migration step, matching the "on by default, with an account-wide toggle to disable" decision.

### Cron endpoint

New file `app/api/cron/deadline-reminders/route.ts`, a `GET` handler (Vercel Cron issues `GET` requests).

**Authentication:** reject anything whose `Authorization` header isn't `Bearer ${process.env.CRON_SECRET}` with a 401, before touching Supabase or Resend. This is the only thing standing between this route and the public internet, since it uses the service-role key internally.

**Data access:** a new server-only helper (not `"use client"`, never imported by client code) creates a Supabase client with `SUPABASE_SERVICE_ROLE_KEY` instead of the anon key — this is the first place in the codebase that key gets used for anything other than sitting unused in `.env.example`. It bypasses RLS by design: the cron job legitimately needs every user's `saved_scholarships` rows and email address, not just one user's own (RLS on `saved_scholarships` is `auth.uid() = user_id`, which a service-role-authenticated request isn't subject to).

**Row selection:** query `saved_scholarships` where `award_kind = 'catalogue'` and `reminder_sent_at is null`, joined against `profiles` to also require `deadline_reminders_enabled = true` for that row's `user_id`.

**Resolving award data:** fetch the app's own `/api/scholarships` once per cron run — `` `https://${process.env.VERCEL_URL}/api/scholarships` `` in production (Vercel sets `VERCEL_URL` automatically, no new env var needed), falling back to `http://localhost:3000/api/scholarships` when `VERCEL_URL` is unset (local/manual testing). This reuses the route's existing one-day `revalidate` cache rather than re-scraping Queen's on every cron tick. Build a `Map<string, CatalogueAward>` keyed by `id` from the response's `scholarships` array.

**Per-row decision:** for each selected `saved_scholarships` row, look up `award_id` in the map.
- Not found (award no longer in the live catalogue) → skip. Never invent data about an award QScout can no longer see.
- Found → `const deadlineText = extractDeadline(award.details)`. Null → skip (no extractable deadline).
- `const deadlineDate = resolveDeadlineDate(deadlineText)`, `const daysUntil = Math.ceil((deadlineDate.getTime() - startOfToday.getTime()) / 86400000)`.
- Qualifies for a reminder when `0 <= daysUntil <= 7`.

This "which rows qualify" step is factored into one pure, exported function so it can be unit-tested without touching Supabase or Resend:

```ts
type SavedReminderRow = { userId: string; awardId: string };
type QualifyingReminder = { userId: string; award: CatalogueAward; deadlineText: string; daysUntil: number };

function findQualifyingReminders(
  rows: SavedReminderRow[],
  catalogue: Map<string, CatalogueAward>,
  today: Date = new Date()
): QualifyingReminder[]
```

For each row: look up `catalogue.get(row.awardId)`; skip if not found; run `extractDeadline(award.details)`, skip if null; run `resolveDeadlineDate(deadlineText, today)` and compute `daysUntil`; include in the result only when `0 <= daysUntil <= 7`. `rows` is already pre-filtered by the caller's Supabase query to `award_kind='catalogue'`, `reminder_sent_at IS NULL`, and `deadline_reminders_enabled=true`, so this function only has to decide the date-window question, not re-check those conditions.

Everything around this function (the Supabase queries, the `/api/scholarships` fetch that builds the `catalogue` map, the Resend call, the `reminder_sent_at` write) stays in the route handler as I/O.

**Sending:** for each qualifying row, look up the student's email via `serviceClient.auth.admin.getUserById(row.user_id)` (every account is guaranteed an `@queensu.ca` address by the existing `enforce_queensu_email` trigger). POST directly to Resend's `https://api.resend.com/emails` endpoint with `Authorization: Bearer ${RESEND_API_KEY}` — a plain `fetch()` call, not the `resend` npm package, since a single JSON POST doesn't justify a new dependency. Only on a confirmed successful send, update that row's `reminder_sent_at = now()`.

**Response:** the route returns `{ checked: number, sent: number }` as JSON, so a run's outcome is visible in Vercel's function logs.

**`vercel.json`** (new file at repo root):

```json
{
  "crons": [
    { "path": "/api/cron/deadline-reminders", "schedule": "0 13 * * *" }
  ]
}
```

Once daily at 13:00 UTC (~8-9am Eastern, a reasonable morning-delivery time; not a hard requirement, adjustable later without any code change).

### Email content

Plain HTML, sent via the Resend API call above.

- **Subject:** `Reminder: {award.title} closes in {daysUntil} days`
- **Body:** the award title; the deadline exactly as published (`deadlineText`, never reformatted — same fidelity principle `extractDeadline` already follows); a "View official page" link to `award.sourceUrl` (the same link the app itself shows as "View official Queen's scholarship page" on `/scholarships` — no invented per-award URL, since Queen's doesn't publish one); a link back to `/scholarships?view=saved`; the same non-affiliation and "guidance, not a final decision — confirm on the official page" language already used elsewhere in the app (`/why-qscout`, the eligibility page); and a line pointing to `/settings` to turn reminders off.
- No unsubscribe-link/token mechanism — this is a single account-level toggle, not a mailing list, so pointing at `/settings` is the correct-weight mechanism per the earlier decision.

### Settings toggle

`/settings` gets one new control: "Email me before a saved deadline," bound to `deadline_reminders_enabled`. Follows the existing pattern exactly:
- `StudentProfile` (`app/lib/profile.ts`) gains `deadlineRemindersEnabled?: boolean`.
- `loadProfile`/`saveProfile` map it to/from the `deadline_reminders_enabled` column, the same way every other boolean/enum profile field already round-trips.
- Rendered as a toggle control alongside the other Settings fields, consistent with the page's existing controls.

### Error handling

Per-row and non-fatal, so one bad row never blocks the rest of the run:
- Resend send fails for a row → log it, do not set `reminder_sent_at`, move to the next row. It's picked up again on the next day's run (still within the `<= 7 days` window, or later if the deadline is close — either way it isn't silently lost).
- `auth.admin.getUserById` fails or returns no email for a row → log, skip that row.
- The `/api/scholarships` fetch itself fails → log and return early with `{ checked: 0, sent: 0 }`. Nothing was marked sent, so the next day's run retries from a clean slate.

## Testing / verification

- A small assert-based self-check (matching the existing `.mts` convention) covering the pure "which rows qualify" function: a row whose deadline is exactly 7 days out qualifies; one 8 days out does not; one 0 days out (today) qualifies; one already past does not; a row with `reminder_sent_at` already set is excluded regardless of date; a row whose `award_id` isn't in the catalogue map is excluded; a row whose award has no extractable deadline is excluded.
- Manual verification of the route itself: trigger `GET /api/cron/deadline-reminders` directly with the correct `CRON_SECRET` header against Resend's test-mode sending domain, confirm the test email arrives with correct subject/body/links, confirm the corresponding `saved_scholarships.reminder_sent_at` is set, and confirm a second manual trigger sends nothing further for that same row.
- Manual verification of the Settings toggle: turn it off, confirm a row that would otherwise qualify is excluded from the next cron run's selection; turn it back on, confirm it's included again (assuming `reminder_sent_at` is still null).
