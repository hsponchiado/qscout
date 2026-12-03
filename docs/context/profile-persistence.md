# Profile and persistence

Authentication and durable user profiles use Supabase. The profile currently supports scholarship-specific fields including:

- `study_stage`
- `academic_standing`
- `financial_need`
- `residency`
- `eligibility_groups`
- `funding_amount`
- `deadline_reminders_enabled` (defaults to `true`; a Settings toggle for deadline reminder emails)
- `profile_nudge_emails_enabled` (defaults to `true`; a Settings toggle for the weekly quick-wins nudge email)
- `seen_match_ids` (`text[] not null default '{}'`; not a Settings toggle — the set of `"static:<id>"`/`"catalogue:<id>"` keys that were strong matches when the student last loaded home, written by `saveSeenMatches` (`app/lib/profile.ts`) and diffed by `app/page.tsx` to build the "New since your last visit" block)
- `tour_seen_home`, `tour_seen_scholarships` (both default to `false`; not Settings toggles — each is written by `markTourSeen` (`app/lib/profile.ts`) when the corresponding guided tour closes, so the "seen" state follows the account rather than the browser; see Guided product tour below)

These two tour columns need the same manual Supabase SQL-editor migration as every other `supabase/schema.sql` change in this repo (see `setup.md`), and — unlike most such migrations — the sequencing matters here: run it *before* the code deploys, not after. If the code ships first, `loadProfile` reads the missing columns back as `undefined`, `app/page.tsx`'s `profile.tourSeenHome ?? false` turns that into `seenOverride={false}`, and `ProductTour` treats `false` as "definitely not seen yet" — forcing the home tour open on every page load (and, since `app/page.tsx` re-runs `loadProfile` on every Supabase auth event including a token refresh, potentially mid-session) until the migration is applied. Not a data-loss or security risk, just an anti-social UX regression worth sequencing correctly.

`seen_match_ids` needs the same manual Supabase SQL-editor migration, but — unlike the tour columns — its un-migrated failure mode is benign and needs no particular sequencing: `loadProfile` reads it back as `undefined`, `newMatchRows` treats `undefined`/empty as "seed silently," so the block simply never appears, and the only other symptom is one console error per home load from the `saveSeenMatches` write failing. No wrong data is shown either way.

**Removed:** `application_effort` (and its onboarding/settings question, `ScholarshipContext.applicationEffort`, its two scoring rules in `catalogueRelevance`, and its entry in the chat assistant's safe-profile whitelist) was removed by request — the question added onboarding friction without meaningfully narrowing matches. `supabase/schema.sql` no longer adds this column for fresh projects, but an already-deployed project's `profiles` table still has it with real student answers in it; nothing in the app reads or writes it anymore, so it's a harmless unused column unless you also want to drop it by hand.

The pgvector migration (`embedding`, `embedded_text_hash`, `match_scholarships`) is safe to apply before or after the code deploys, unlike the tour columns: until it is applied, chat retrieval fails and falls back to the full catalogue. `scripts/check-chat-prompt.mts` now runs with `npx tsx` since `chat.ts` has a runtime import.

Run the relevant statements in `supabase/schema.sql` when connecting an older Supabase project that does not yet have these columns. `app/lib/profile.ts`'s upsert falls back to a legacy-column-only save when Supabase reports a missing column — check for both Postgres's native `42703` and PostgREST's `PGRST204` (the actual code Supabase's REST API returns for this case; a fallback that only checks `42703` will miss it in production).

`app/lib/profile.ts` performs a full upsert and includes a fallback for older database schemas. Keep that compatibility path until all active environments have migrated.

The chat assistant (`app/lib/chat.ts`) only ever sends a deliberately narrow subset of this profile to Gemini — `name`, `program`, `year`, `studyStage`, `academicStanding`, `fundingAmount`, `opportunityTypes`, `interests`, `skills`. `financialNeed`, `residency`, and `eligibilityGroups` are never sent, enforced by an explicit field whitelist (not `Object.entries`) so a caller can't accidentally leak them by passing the full profile object. `scripts/check-chat-prompt.mts` asserts this holds even when a caller tries to smuggle the excluded fields in directly. If a future change needs to send more profile data to Gemini, update that whitelist and its self-check together — don't add a field to `StudentProfile` and assume it's automatically excluded.

Saved awards carry a device-local application checklist (`app/components/ApplicationProgress.tsx`, shown in the `/scholarships` detail panel's How to apply section for saved awards and on `/tracker` rows). Tasks come from `applicationTasks` in `app/lib/tracker.ts`: one per published document from `howToApply(award).documents`, then "Submit your application" (or "Confirm your nomination with your faculty"); automatic awards have only a pre-completed "Nothing to submit" task; unknown-type awards end with "Check the official page". Ticks live under `qscout-application-checklist` (`{ "<kind>:<id>": taskIds[] }`), registered in `LOCAL_SCHOLARSHIP_DATA_KEYS`. The tracker stage (`application_status`) stays authoritative: a Submitted/Result stage counts the submit task as done, but ticking it never changes the stage (a hint links to `/tracker`). A Closed deadline with nothing submitted shows "Missed" instead of a next task. Self-checked in `scripts/check-tracker.mts`.

Individual scholarship answers are currently saved on the user's device. When changing their storage format:

- namespace values by scholarship identifier;
- do not count placeholder values as answered;
- preserve backward compatibility or migrate existing values;
- avoid storing more sensitive information than the matcher needs; and
- clearly distinguish an unanswered value from “I'm not sure.”

The two current device-local answer stores are `qscout-scholarship-specific-answers` (the 11 static scholarships' own questions, kept in both `sessionStorage` and `localStorage`) and `qscout-scholarship-catalogue-answers` (live catalogue awards' generated questions, `localStorage` only). An older key, `qscout-scholarship-answers`, is dead — nothing writes to it anymore; do not reintroduce a read path that depends on it. `app/scholarships/page.tsx`'s `deriveStaticAnswers(context)` computes auto-fill defaults for the 11 static scholarships directly from the live profile (`ScholarshipContext`) on every profile change, merged under a `manualStaticAnswersRef` snapshot so a manually-answered question is never silently overwritten by a recomputed default. Don't merge auto-fill defaults into `answers` state without that kind of override-priority guard — a stale first-render default (e.g. `emptyContext`'s `studyStage: "current-undergrad"`) can otherwise get permanently locked in before the real profile finishes loading.

These stores are keyed per browser, not per account, so they need an ownership guard. `app/lib/profile.ts`'s `claimLocalScholarshipData(userId)` (called from `app/page.tsx` as soon as a session is known, before any answers are read) records the owning account in `qscout-local-data-owner` and clears the stores when a different account signs in; data with no owner yet is adopted rather than wiped, so existing students keep their answers. `AuthScreen.tsx`'s sign-up path also clears them outright. Without this, a new account on a shared browser inherited the previous account's answers (a stale identity "yes" made the Ontario Indigenous Student Bursary a strong match for an account with no identity groups). Self-checked by `scripts/check-local-data-owner.mts` (run with `npx tsx`). Any new device-local answer key must be added to `LOCAL_SCHOLARSHIP_DATA_KEYS` so this guard and Settings sign-out cover it.
