# Feedback board

## Problem

The builder (Henrique) has no structured way to learn what QScout students actually want next. Ad-hoc feedback has no visibility into what's popular versus a one-off request. A lightweight, upvotable feedback board lets students propose ideas and surface the most-wanted ones by vote count.

## Scope

**In scope:**
- Signed-in QScout users can submit a feedback post: a short title, an optional longer description.
- Any signed-in user can upvote any post (including their own); clicking again removes the vote.
- The list is sorted by upvote count descending, ties broken by newest first.
- A user can soft-delete their own post; it disappears from everyone's view, including their own, once deleted.
- The builder can still see soft-deleted posts, but only by querying the `feedback_posts` table directly in the Supabase dashboard (which runs with elevated privileges and bypasses Row Level Security) — no in-app admin view.
- Each post shows the poster's name (their profile display name, snapshotted at submit time).

**Out of scope (explicit, this round):**
- Editing a post after submission.
- Comments/replies on a post.
- Status labels (planned / in progress / done) or any admin workflow beyond direct database access.
- Categories, tags, or filtering.
- Anonymous posting or hiding the poster's identity.
- Pagination — the list is expected to stay small enough for a single page for the foreseeable future; add it later if the list grows large enough to matter.

## Design

### Data model

Two new tables in `supabase/schema.sql`, following this repo's existing conventions (see `saved_scholarships` for the closest analog — a `user_id`-owned table with `auth.uid()`-scoped RLS):

```sql
create table feedback_posts (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references profiles(id) on delete cascade,
  author_name text not null,
  title text not null,
  description text,
  upvote_count integer not null default 0,
  created_at timestamptz default now(),
  deleted_at timestamptz
);
alter table feedback_posts enable row level security;
create policy "users insert own feedback posts" on feedback_posts for insert with check (auth.uid() = user_id);
create policy "users soft-delete own feedback posts" on feedback_posts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "signed-in users read non-deleted feedback posts" on feedback_posts for select using (auth.uid() is not null and deleted_at is null);

create table feedback_votes (
  id uuid primary key default uuid_generate_v4(),
  post_id uuid not null references feedback_posts(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz default now(),
  unique(post_id, user_id)
);
alter table feedback_votes enable row level security;
create policy "users manage own feedback votes" on feedback_votes for all using (auth.uid() = user_id);

create or replace function public.sync_feedback_post_upvote_count()
returns trigger as $$
begin
  if (tg_op = 'INSERT') then
    update feedback_posts set upvote_count = upvote_count + 1 where id = new.post_id;
    return new;
  elsif (tg_op = 'DELETE') then
    update feedback_posts set upvote_count = upvote_count - 1 where id = old.post_id;
    return old;
  end if;
  return null;
end;
$$ language plpgsql security definer;

drop trigger if exists sync_feedback_post_upvote_count_trigger on feedback_votes;
create trigger sync_feedback_post_upvote_count_trigger
  after insert or delete on feedback_votes
  for each row execute function public.sync_feedback_post_upvote_count();
```

`author_name` is a snapshot (copied from the poster's profile at submit time), not a live join to `profiles` — this avoids needing a new public-read policy on `profiles` (currently `auth.uid()`-scoped only) just to display a name. `upvote_count` is trigger-maintained so it can never drift from the actual `feedback_votes` rows or be forged by a client — the count is read-only from the application's perspective. The `security definer` on the trigger function is necessary because a normal user's RLS grant on `feedback_posts` only permits updating their *own* `user_id` row (per the soft-delete policy above), but the trigger must be able to bump the count on a post owned by someone else when a *different* user votes on it.

The soft-delete update policy technically also permits a user to rewrite their own post's `title`/`description` via the same policy (Postgres RLS scopes rows, not columns) — accepted as a low-severity gap for v1, consistent with this repo's existing pragmatic risk-acceptance style (e.g. the accepted sign-in brute-force risk in the Authentication section of CLAUDE.md): a user tampering with their own already-low-stakes feedback text isn't a security concern, unlike vote-count integrity, which the trigger protects regardless.

### Data-access helpers — `app/lib/feedback.ts`

Mirrors the shape of `app/lib/saved-scholarships.ts`:

```ts
export type FeedbackPost = {
  id: string;
  authorName: string;
  title: string;
  description: string | null;
  upvoteCount: number;
  createdAt: string;
  hasVoted: boolean;
};

export async function loadFeedbackPosts(userId: string): Promise<FeedbackPost[]>
export async function submitFeedbackPost(userId: string, authorName: string, title: string, description: string): Promise<void>
export async function toggleFeedbackVote(userId: string, postId: string, currentlyVoted: boolean): Promise<void>
export async function deleteFeedbackPost(userId: string, postId: string): Promise<void>
```

`loadFeedbackPosts` does two queries — all non-deleted posts (sorted `upvote_count desc, created_at desc`), and the current user's own vote rows — and merges them into `hasVoted` client-side, the same two-query-then-merge pattern already used elsewhere in this app (e.g. `app/scholarships/page.tsx` merging saved-award state onto the catalogue).

### Page — `app/feedback/page.tsx`

Signed-in-gated the same way `app/settings/page.tsx` is: on mount, check for a Supabase session; if signed out, show a short message instead of the board (no hard redirect, matching Settings' existing pattern). No onboarding requirement — feedback isn't scholarship-specific, so a signed-in-but-not-yet-onboarded user can still use it. Because onboarding isn't required, `profile.name` may be empty when submitting; the page passes `"A QScout student"` as the `authorName` snapshot in that case rather than an empty string.

Layout: a submit form (title input, optional description textarea, submit button) above the list. Below it, one card per post: title, description (if present), `authorName`, relative or short date, an upvote button showing the count (visually indicates whether the current user has voted, e.g. filled vs outline), and — only on the current user's own posts — a delete action with a confirmation step before soft-deleting (matching this app's existing pattern of confirming destructive actions, e.g. sign-out doesn't need one, but this is user-generated content being permanently hidden).

Voting and deleting both update local state optimistically (matching `toggleSave` in `app/scholarships/page.tsx`'s existing optimistic-update-with-rollback pattern) rather than waiting on a round-trip before the UI reflects the change.

### Navigation

`app/components/CardNav.tsx`'s "Your profile" group gets one new link: `{ label: "Feedback", href: "/feedback" }`, alongside the existing Settings/Saved/Why QScout/Terms & Privacy links.

### Testing

`loadFeedbackPosts`'s merge logic (posts + own-vote-rows → `hasVoted`) is the one piece of non-trivial pure logic here — worth a small self-check script (`scripts/check-feedback.mts`, following this repo's existing `check-*.mts` convention) asserting the merge and the sort order (`upvote_count desc, created_at desc`) behave correctly on a few synthetic rows. The Supabase-touching functions themselves (insert/toggle/delete) aren't unit-testable without a live database, consistent with how this repo already treats `saved-scholarships.ts`.

## Manual verification

1. Sign in as one test account, submit a post with a title only, then another with a title + description. Confirm both appear.
2. Sign in as a second test account (or use a private window), upvote both posts, confirm counts increase and the higher-voted one sorts to the top.
3. Upvote-toggle: click the same post's upvote again, confirm the count decreases and the "voted" visual state clears.
4. As the post's original author, delete one of the two test posts; confirm it disappears from the list for both accounts.
5. In the Supabase dashboard's table editor, confirm the deleted post's row still exists in `feedback_posts` with a non-null `deleted_at`, and that `upvote_count` matches the actual row count in `feedback_votes` for a couple of posts.
6. Sign out and visit `/feedback` directly; confirm it shows a signed-out message instead of the board.
7. Confirm the new "Feedback" nav link appears under "Your profile" and navigates correctly.
8. Run `node scripts/check-schema-rls-coverage.mts` after the schema change.
9. Run `node scripts/check-feedback.mts`.
