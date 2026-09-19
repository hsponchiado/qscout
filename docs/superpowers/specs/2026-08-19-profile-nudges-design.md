# Profile-completeness nudges design

## Problem

QScout now has an application tracker (shipped earlier this session) giving students a reason to return once they've started applying. This is the second of two planned retention features: a nudge that pulls students back *before* that point — while they're still discovering matches — by pointing out awards that are close to becoming a strong match but need a couple more per-award questions answered.

The underlying data already exists: `app/lib/catalogue-matching.ts`'s `catalogueChecklist`/`catalogueEvaluation` (built for the match-score feature) already know, per award, which signals are `"unknown"` versus resolved. This feature surfaces that existing signal as an actionable nudge rather than computing anything new.

## Scope

**In scope:**
- A **"quick win"** award: a catalogue award where `catalogueEvaluation(...).status === "review"` and its checklist has at most 2 `"unknown"` items.
- An in-app dismissible-for-the-session banner on `/scholarships`, listing the student's current quick wins with direct links to each award's `/eligibility` page.
- A weekly digest email (new cron route, reusing the existing Resend integration) summarizing quick-win count, gated by a new `profile_nudge_emails_enabled` profile column and Settings toggle (default `true`, matching the existing `deadline_reminders_enabled` convention).

**Out of scope:**
- The 7 static scholarships. This feature only scans catalogue awards, matching the existing boundary already used by the deadline-reminder pipeline and chat grounding.
- Syncing per-award answers to Supabase. Per-award eligibility answers remain device-local (an existing, deliberate design decision — see `CLAUDE.md`'s Profile and persistence section); the weekly email computes quick wins from the onboarding profile only, and may occasionally re-mention an award the student already resolved in-app. The in-app banner, which does have access to real per-award answers via existing client state, is fully accurate.
- Any new filter/tab/sort integration on `/scholarships`. The banner is a standalone list of links to `/eligibility`, not a new view of the existing catalogue grid — this avoids touching the tab/sort/pagination code that's already been through two review cycles this session.
- Send-frequency throttling or deduplication beyond the weekly cron cadence itself. The same unresolved quick wins can be mentioned again the following week — that's the intended recurring nudge, not a bug to suppress.
- Any change to the existing deadline-reminder pipeline or application tracker. This is a fully separate cron route and email type.

## Design

### Architecture — reusing the existing checklist engine

No new matching logic. A new pure function `findQuickWins(catalogue: CatalogueAward[], context: ScholarshipContext): CatalogueAward[]` lives in `app/lib/catalogue-matching.ts` alongside the existing checklist functions (already server-safe — no `"use client"` directive in that file) and is the single source of truth for both surfaces:

```ts
export function findQuickWins(catalogue: CatalogueAward[], context: ScholarshipContext): CatalogueAward[] {
  return catalogue.filter((award) => {
    const evaluation = catalogueEvaluation(award, context, {});
    if (evaluation.status !== "review") return false;
    const checklist = catalogueChecklist(award, context, {});
    return checklist.filter((item) => item.status === "unknown").length <= 2;
  });
}
```

Both surfaces call this with the same `context`; they differ only in whether real per-award answers exist to refine the picture further (the in-app banner has them via existing client state; the email does not, per the out-of-scope note above — `findQuickWins` itself always evaluates with `answers = {}`, since it's specifically finding awards resolvable from the onboarding profile alone).

### In-app banner

A small dismissible-for-the-session card in the "Your scholarship workspace" section of `/scholarships`, positioned above the existing tabs. Text: *"N awards are close to being a match — answer a couple more questions to find out."* Expands to list the top few quick-win award titles as direct links to `/eligibility` (reusing the existing `eligibilityHref("catalogue", award.id)` helper — no new routing). Dismissal is session-only (not persisted), consistent with this being a recurring nudge rather than a one-time tip.

### Weekly email

A new cron route, `app/api/cron/profile-nudges/route.ts`, mirroring the existing `app/api/cron/deadline-reminders/route.ts`'s shape: `CRON_SECRET`-bearer-gated, fetches the live catalogue once via the existing `/api/scholarships` self-fetch pattern, then for each profile with `profile_nudge_emails_enabled = true`, builds that student's `ScholarshipContext` from their profile row and calls `findQuickWins`. If the result is non-empty, sends a digest email via a new `app/lib/profile-nudge-email.ts` (mirroring `app/lib/reminder-email.ts`'s structure: a pure `buildProfileNudgeEmail` content-builder plus a `sendProfileNudgeEmail` Resend-calling wrapper) using the existing `RESEND_API_KEY`/`REMINDER_EMAIL_FROM` env vars. Scheduled weekly in `vercel.json` alongside the existing daily deadline-reminder cron entry.

### Settings

A new `profile_nudge_emails_enabled` boolean column on `profiles` (`alter table profiles add column if not exists profile_nudge_emails_enabled boolean not null default true`, matching the idempotent-migration pattern already used throughout this project), with a new toggle on `/settings` next to the existing deadline-reminder toggle.

## Edge cases

- **Sparse/mostly-unsure profiles self-limit correctly**: the emptier the onboarding profile, the more checklist items stay `"unknown"` per award, so fewer awards clear the "≤2 unknown" bar — a brand-new student with a mostly-default profile won't be told they have "140 quick wins."
- **Zero quick wins**: the cron sends nothing that week for that student, matching the existing deadline-reminder pipeline's convention of skipping when nothing qualifies.
- **No dedup/one-shot suppression**: unlike the deadline reminder's one-shot `reminder_sent_at`, this is an intentionally recurring weekly nudge with no "already sent" flag.
- **Static scholarships**: never appear in the banner or email, by design (out of scope above).
- **A quick win resolved in-app between email sends**: acceptable staleness, explicitly accepted in Scope above.

## Testing / verification

Follows this repo's existing convention (assert-based `scripts/check-*.mts`, no test framework):
- `findQuickWins` gets test cases extending the existing `scripts/check-catalogue-checklist.mts`: an award with 0 unknown items and `"review"` status qualifies; an award with 3+ unknown items is excluded; an award with `"match"` or `"not-eligible"` status is excluded regardless of unknown count; an empty catalogue returns an empty list.
- `buildProfileNudgeEmail` gets a new `scripts/check-profile-nudge-email.mts` (mirroring `scripts/check-reminder-email.mts`'s structure): asserts the quick-win count and at least one award title appear in the subject/body, and that the email correctly omits itself (via the cron route's own logic, not this function) when the list is empty.

No automated coverage for the cron route's Supabase iteration, the Settings toggle, or the in-app banner UI — matches this project's existing convention for UI-only and direct-Supabase-call code. Manual verification:
1. With a profile that has several `"review"`-status awards close to qualifying, open `/scholarships` and confirm the banner appears with an accurate count, and that each linked award opens the correct `/eligibility` page.
2. Dismiss the banner, reload the page, confirm it reappears (session-only dismissal, not permanent).
3. Toggle `profile_nudge_emails_enabled` off in Settings, trigger `GET /api/cron/profile-nudges` with the correct `CRON_SECRET` header, and confirm no email is sent for that student; toggle it back on and confirm one is sent (check the Resend dashboard or logs).
4. Confirm a student with a fully generic/default profile does not receive an implausibly large quick-win count.
