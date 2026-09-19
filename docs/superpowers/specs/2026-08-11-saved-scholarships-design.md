# Saved scholarships + deadlines design

## Problem

CLAUDE.md already lists "saved scholarships, application status, deadlines, and reminders" as a good next investment, and it's the single feature most directly aimed at making scholarship-hunting easier: today a student has no way to mark an award as "I'm interested in this" and come back to it later, and no way to see which of the awards they care about are due soon. Every award's deadline (when published at all) is buried in a paragraph of free text, never surfaced as a fact a student can scan.

This design covers the first, foundational slice: bookmarking an award and seeing saved awards in one place with a best-effort deadline. Reminders, an application-status tracker, and a requirements checklist are related ideas raised during brainstorming but are explicitly out of scope here — they can build on this foundation in later rounds.

## Scope

**In scope:**
- A student can save/unsave any scholarship — one of the 6 static flagship scholarships or any award from the live catalogue (~186 awards) — from its card.
- Saved scholarships persist to the student's account (Supabase), so they follow the student across devices and browser sessions.
- A new "Saved" tab on `/scholarships`, alongside the existing Recommended / All routes / Strong matches / Needs review tabs, listing only saved awards.
- A best-effort deadline, extracted from the award's own published text, shown only within the Saved tab.

**Out of scope (explicitly deferred):**
- Deadline reminders (email, browser notification, or otherwise).
- An application-status tracker (e.g. "not started / in progress / submitted").
- A requirements checklist per award.
- Structured deadline data sourced from anywhere other than the award's own text (e.g. a manually curated deadline database) — that would be a separate, much larger provenance effort.
- Any change to the existing eligibility Q&A flow, matching logic, or the catalogue source pipeline.

## Data model

A new Supabase table, `saved_scholarships`, following the exact pattern the project already uses for `opportunity_feedback` in `supabase/schema.sql`:

```sql
create table saved_scholarships (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references profiles(id) on delete cascade,
  award_kind text not null check (award_kind in ('static','catalogue')),
  award_id text not null,
  created_at timestamptz default now(),
  unique(user_id, award_kind, award_id)
);
alter table saved_scholarships enable row level security;
create policy "users manage own saved scholarships" on saved_scholarships for all using (auth.uid() = user_id);
```

No award content (title, details, value, etc.) is duplicated into this table — only the reference (`award_kind`, `award_id`). `award_kind`/`award_id` mirror the `kind`/`id` fields already used by the existing `EligibilityPayload` type in `app/scholarships/page.tsx`, so the same identifiers that already uniquely address a static scholarship or a catalogue award are reused here rather than inventing a new identifier scheme.

At render time, a saved row is resolved against whatever is already loaded client-side on `/scholarships`: the hardcoded `scholarships` array for `award_kind: "static"`, or the fetched `catalogue` array (from `/api/scholarships`) for `award_kind: "catalogue"`. This keeps saved catalogue awards "live" — if Queen's edits an award's published text, a student's saved reference shows the current text, not a stale snapshot from when they saved it.

## New module: `app/lib/saved-scholarships.ts`

Mirrors the existing `getSupabaseClient()` reuse pattern from `app/lib/profile.ts` rather than duplicating Supabase client setup:

- `loadSavedAwards(userId: string): Promise<{ kind: "static" | "catalogue"; id: string }[]>`
- `saveAward(userId: string, kind: "static" | "catalogue", id: string): Promise<void>`
- `unsaveAward(userId: string, kind: "static" | "catalogue", id: string): Promise<void>`

Each function returns gracefully (no-op / empty list) when `getSupabaseClient()` returns `null` (Supabase not configured), matching the defensive pattern already used in `profile.ts`.

## Deadline extraction

A new small function, e.g. `extractDeadline(details: string): string | null`, using a regex tuned for common deadline phrasing already observed in real award text during this project's earlier work (e.g. "by October 31", "deadline: February 15", "no later than..."). It returns `null` when no confident match is found — the UI shows nothing in that case, never a guess, consistent with CLAUDE.md's principle of never inventing a requirement or deadline.

This function is called only for awards rendered in the Saved tab, not for every card in the catalogue — it does not reintroduce the meta-line clutter that was just removed from the general card view.

When a deadline is found, it is labeled clearly as coming from the award's own published description (e.g. "Deadline mentioned in this award's description: October 31"), not as a confirmed, QScout-verified date — the official award page remains authoritative, consistent with the rest of the product's disclaimers.

## UI changes (`app/scholarships/page.tsx`)

- **Bookmark toggle**: a small icon button added to both `ScholarshipCard` and `CatalogueCard`, toggling saved state for that award. Uses lucide-react's `Bookmark` icon (filled when saved, outline when not), matching the file's existing icon-button style (it already imports several lucide-react icons).
- **Saved tab**: a fifth entry in the existing tab row (`Recommended for you`, `All routes`, `Strong matches`, `Needs review`, **`Saved`**), with the same count-badge treatment (`<span>{count}</span>`) already used by the other tabs.
- **Saved tab contents**: only awards the student has saved, each resolved to its full `ScholarshipDefinition` or `CatalogueAward` from the already-loaded data. Sorted by extracted deadline ascending (soonest first); awards with no extractable deadline sort after all dated ones, ordered by `created_at` (most recently saved first) as a secondary sort.
- **Guest (signed-out) behavior**: `/scholarships` keeps working without sign-in, unchanged. Clicking the bookmark icon while signed out shows a lightweight prompt directing the student to sign in (reusing the existing auth entry point on `/`) rather than silently failing or throwing.
- **Unresolvable saved award**: if a saved catalogue award's `id` no longer appears in the current day's fetched `catalogue` (Queen's removed it, or QScout's curated source list changed), the Saved tab renders a small placeholder card — "This award is no longer listed in the live catalogue" — with an unsave action, instead of crashing or silently vanishing.

## Error handling

- Supabase not configured (`getSupabaseClient()` returns `null`): saving/unsaving becomes a no-op with a toast-free, non-blocking failure — the bookmark icon simply doesn't toggle. This matches how the rest of the app already degrades when Supabase env vars are absent.
- Network/save failure: the bookmark icon's optimistic UI state (if any) reverts, and the action can be retried; no error boundary or page-level failure.
- Duplicate saves are prevented at the database level (`unique(user_id, award_kind, award_id)`), so the client can treat "save" as idempotent.

## Testing / verification

No new automated test framework (consistent with the rest of this project). Manual verification:

1. `npm run build` and `npx tsc --noEmit`.
2. Signed out: confirm `/scholarships` still loads and browses normally; confirm clicking a bookmark icon prompts sign-in instead of failing silently.
3. Signed in: save one static scholarship and one catalogue award; confirm the Saved tab count updates immediately and both appear.
4. Reload the page: confirm both saved awards persist (proves the Supabase round-trip, not just local React state).
5. Unsave one award; confirm it disappears from the Saved tab and the count decrements.
6. Confirm a saved award whose text contains a clear deadline phrase shows the extracted deadline line in the Saved tab, and that the same award does *not* show a deadline line when viewed in any other tab.
7. Confirm a saved award with no deadline phrasing in its text shows no deadline line anywhere (no fabricated date).
8. Confirm the general card view (Recommended/All routes/Strong matches/Needs review) is otherwise unchanged — no new meta-line clutter reintroduced.
