# Application tracker design

## Problem

QScout currently has no reason for a student to come back once they've found and saved their matches. The Saved tab (`/scholarships?view=saved`) already exists and already sorts by match status and deadline, but it only ever answers "which awards did I save" — never "where am I in actually applying to them." Once a student has saved their strong matches, there's nothing left to check back for until a deadline reminder email happens to fire.

This is the first of two retention features being built (the second, profile-completeness nudges, is a separate follow-up brainstorm/spec once this one ships). It's the higher-priority piece: it's already flagged as the top "next investment" in `CLAUDE.md`, and it builds directly on infrastructure that already exists — the `saved_scholarships` table, `saved-scholarships.ts`, and the deadline reminder cron/email pipeline.

## Scope

**In scope:**
- A 4-stage application status (`not-started` → `in-progress` → `submitted` → a decided outcome of `awarded` or `not-awarded`) trackable per saved scholarship.
- Status is only trackable for scholarships the student has already Saved — no status control on the wider catalogue.
- The status control and status-based sorting live on the existing Saved tab; no new route or page.
- The existing deadline reminder email pipeline stops emailing about awards that are `submitted`/`awarded`/`not-awarded`, and escalates its copy when a `not-started` award's deadline is approaching.

**Out of scope:**
- A dedicated tracker page (e.g. a new `/applications`-style route). `CLAUDE.md` explicitly flags that the legacy `/applications` route was removed and should not be reintroduced without being asked — this feature was deliberately scoped to the existing Saved tab instead.
- A checklist/document-readiness layer per award (transcripts, references, essays). Considered during brainstorming as a more detailed alternative to the 4-stage status; deferred as a possible future iteration on top of this, not part of this feature.
- Any change to static scholarships' inclusion in the deadline reminder pipeline. Static scholarships already don't have machine-extractable deadlines and are already excluded from `findQualifyingReminders`; this feature does not change that boundary.
- Profile-completeness nudges. Separate feature, separate brainstorm/spec cycle.
- Automatically detecting or verifying actual application status with Queen's. Status is entirely self-reported by the student, same as every other QScout answer — QScout has no way to confirm an application was actually submitted, and the UI should not imply otherwise.

## Design

### Data model

Extends the existing `saved_scholarships` table (same pattern already used for `reminder_sent_at` — an idempotent `alter table ... add column if not exists`, no new table, no migration framework):

```sql
alter table saved_scholarships add column if not exists application_status text not null default 'not-started'
  check (application_status in ('not-started','in-progress','submitted','awarded','not-awarded'));
alter table saved_scholarships add column if not exists application_status_updated_at timestamptz;
```

`app/lib/saved-scholarships.ts` gains:
- `setApplicationStatus(userId, kind, id, status)` — updates the existing saved row's `application_status` and `application_status_updated_at`. Assumes the row already exists (the UI only ever shows the control on already-saved awards); no separate insert path.
- `loadSavedAwards` returns each row's `application_status` alongside the existing `kind`/`id`, so the Saved tab can render current status immediately on load without a second round trip.

Existing saved rows default to `not-started` automatically via the column default — no backfill script needed.

### UI on the Saved tab

Each saved card (`ScholarshipCard` and `CatalogueCard` in `app/scholarships/page.tsx`) gains an optional prop, passed truthy only from the Saved-tab render path, that shows a status control:

`Application status: [Not started ▾]` — a `<select>` matching the dropdown style already used for eligibility questions (no new UI pattern), with options Not started, In progress, Submitted, Awarded, Not awarded.

Placement: in the card's existing meta row, near the save-toggle and deadline text — visually distinct from the match-status badge (Strong match/Needs review) so match-confidence and application-progress don't get visually confused. Color language:
- Not started / In progress / Submitted: the existing indigo "matcher action" accent (not the green/amber/red trio, which is reserved for match confidence).
- Awarded: green accent — a genuine positive outcome worth calling out.
- Not awarded: muted gray, deliberately not red — red is reserved for errors/ineligibility per the existing convention, not "didn't get this one."

**Saved tab sort order** changes (Saved-tab-only, no effect on other tabs) to surface actionable items first: Not started / In progress (soonest deadline first) → Submitted → Awarded / Not awarded at the bottom, since decided awards need no more attention from the student.

### Deadline reminder integration

Two changes to the existing one-shot reminder pipeline (`app/api/cron/deadline-reminders/route.ts`, `app/lib/reminder-email.ts`), reusing the existing trigger point and `reminder_sent_at` one-shot mechanism — no new cron job:

1. **Stop reminding about awards that don't need it.** The cron query's existing filters (`award_kind = 'catalogue'`, `reminder_sent_at is null`, `deadline_reminders_enabled = true`) gain `application_status not in ('submitted','awarded','not-awarded')`.
2. **Escalate copy for stalled applications.** `ReminderEmailInput` (in `app/lib/reminder-email.ts`) gains an `applicationStatus` field. When status is `not-started`, `buildReminderEmail` uses more direct subject/body copy ("You haven't started this application yet, and it closes in N days") instead of the current neutral "closes in N days" wording. `in-progress` keeps the existing neutral copy unchanged.

This inherits the existing `catalogue`-kind-only boundary of the reminder pipeline (static scholarships lack machine-extractable deadlines and are already excluded) — not a new limitation introduced by this feature.

## Edge cases

- **Existing saved rows**: default to `not-started` via the column default, no backfill needed.
- **Status control scope**: only renders on the Saved tab; never appears on All routes/Strong matches/Needs review/Recommended, where tracking doesn't apply.
- **Unsaving an award**: deletes the row (existing `unsaveAward` behavior, unchanged) — status goes with it, matching expectations (no save, nothing to track).
- **Reminder escalation**: only ever reads status at the existing one-shot trigger point; no new race conditions beyond what the pipeline already handles.

## Testing / verification

Follows this repo's existing convention (assert-based `scripts/check-*.mts`, no test framework) — extending scripts that already exist rather than adding new ones:
- `scripts/check-deadline-reminders.mts` gains cases for the new status filter: a `submitted`/`awarded`/`not-awarded` row never qualifies for a reminder; `not-started`/`in-progress` rows still do.
- `scripts/check-reminder-email.mts` gains cases asserting the escalated subject/copy appears when `applicationStatus` is `not-started`, and the existing neutral copy is unchanged for `in-progress` (and for the case where no status is passed, to confirm backward compatibility with any existing caller).

No automated coverage for the Supabase persistence calls (`setApplicationStatus`, the updated `loadSavedAwards`) or the Saved-tab UI/sort themselves — matches this project's existing convention of no automated coverage for UI-only or direct-Supabase-call code. Manual verification instead:
1. Save a scholarship, open the Saved tab, confirm it shows "Not started" by default.
2. Change its status through each of the 5 options, refresh the page, confirm the change persisted.
3. Save two scholarships with different deadlines, set one to "Submitted," confirm Saved-tab sort order puts the still-active one first regardless of deadline order.
4. Set a catalogue-sourced saved award's status to "Submitted" or "Awarded," manually trigger `GET /api/cron/scrape-scholarships`'s sibling deadline-reminder cron with the correct `CRON_SECRET`, and confirm no reminder email is sent for it even if its deadline is within the usual 7-day window.
5. Set a catalogue-sourced saved award to "Not started" with a deadline inside the 7-day window, trigger the cron, and confirm the resulting email uses the escalated "you haven't started" copy.
