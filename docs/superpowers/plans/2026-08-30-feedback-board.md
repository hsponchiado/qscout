# Feedback Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let signed-in QScout students submit feedback/feature-request posts and upvote each other's posts, sorted by upvote count, so the builder can see what's most wanted.

**Architecture:** Two new Supabase tables (`feedback_posts`, `feedback_votes`) with a trigger-maintained vote count, a small data-access module (`app/lib/feedback.ts`), and a new signed-in-gated page (`app/feedback/page.tsx`) linked from the nav.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Supabase (Postgres + Row Level Security).

## Global Constraints

- Only signed-in users can read, post, or vote — matches this app's existing auth-gated pattern (see `app/settings/page.tsx`).
- A user can soft-delete only their own post (`deleted_at` set, row never hard-deleted); once deleted it disappears from everyone's view, including the poster's own. The builder can still see it by querying `feedback_posts` directly in the Supabase dashboard — no in-app admin view.
- A user can upvote any post including their own, and can remove their own vote by clicking again. `upvote_count` on `feedback_posts` must be trigger-maintained (never client-written) so it can't drift or be forged.
- List sort: `upvote_count` descending, ties broken by `created_at` descending (newest first).
- `author_name` is a snapshot taken at submit time (not a live join to `profiles`) — this repo's `profiles` table has no public-read RLS policy, and adding one just to display a name is out of scope. If the poster has no profile name yet (feedback doesn't require onboarding), the snapshot is `"A QScout student"`.
- No editing, no comments, no status labels, no pagination — explicitly out of scope this round (see the design spec).
- Every new table needs RLS enabled with an `auth.uid()`-scoped policy (or documented allowlist entry) — `scripts/check-schema-rls-coverage.mts` enforces this statically.

---

### Task 1: Database schema — `feedback_posts`, `feedback_votes`, vote-count trigger

**Files:**
- Modify: `supabase/schema.sql` (append at the end of the file)

**Interfaces:**
- Produces: table `feedback_posts` with columns `id uuid`, `user_id uuid`, `author_name text`, `title text`, `description text` (nullable), `upvote_count integer`, `created_at timestamptz`, `deleted_at timestamptz` (nullable). Table `feedback_votes` with columns `id uuid`, `post_id uuid`, `user_id uuid`, `created_at timestamptz`, unique on `(post_id, user_id)`. These exact column names are what Task 2's Supabase queries select/insert/update against.

- [ ] **Step 1: Append the schema changes**

Open `supabase/schema.sql` and add this block at the very end of the file:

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

The trigger function is `security definer` because a normal user's RLS grant on `feedback_posts` only permits updating a row where `auth.uid() = user_id` (the soft-delete policy) — but the trigger must be able to bump `upvote_count` on a post owned by a *different* user when someone else votes on it. This is the same reasoning as `enforce_queensu_email` earlier in this same file (also `security definer`, for the same "must act on a row the invoking role doesn't otherwise own" reason).

- [ ] **Step 2: Verify RLS coverage**

Run: `node scripts/check-schema-rls-coverage.mts`

Expected output includes (among many other PASS lines for existing tables):
```
PASS: feedback_posts: RLS is enabled
PASS: feedback_posts: has at least one policy
PASS: feedback_posts: not on the public or service-role-only allowlist, so its policy must scope to auth.uid()
PASS: feedback_votes: RLS is enabled
PASS: feedback_votes: has at least one policy
PASS: feedback_votes: not on the public or service-role-only allowlist, so its policy must scope to auth.uid()
```
and ends with `All checks passed.` If it doesn't, the most likely cause is a typo in a table/policy name — compare against Step 1's block character-for-character.

- [ ] **Step 3: Commit**

```bash
git add supabase/schema.sql
git commit -m "Add feedback_posts and feedback_votes tables"
```

Note for whoever applies this to the live Supabase project later (not part of this task): like every other `supabase/schema.sql` change in this repo, this block must be manually run in the Supabase dashboard's SQL editor before the feature works against production — nothing in this codebase auto-applies schema changes.

---

### Task 2: Data-access module — `app/lib/feedback.ts`

**Files:**
- Create: `app/lib/feedback.ts`
- Create: `scripts/check-feedback.mts`

**Interfaces:**
- Consumes: `getSupabaseClient` from `./profile` (existing, returns `SupabaseClient | null`).
- Produces (consumed by Task 3):
  - `type FeedbackPost = { id: string; authorName: string; title: string; description: string | null; upvoteCount: number; createdAt: string; hasVoted: boolean; isOwnPost: boolean }`
  - `mergeFeedbackPosts(rows: FeedbackPostRow[], votedPostIds: Set<string>, currentUserId: string): FeedbackPost[]` — pure, exported for testing.
  - `loadFeedbackPosts(userId: string): Promise<FeedbackPost[]>`
  - `submitFeedbackPost(userId: string, authorName: string, title: string, description: string): Promise<void>`
  - `toggleFeedbackVote(userId: string, postId: string, currentlyVoted: boolean): Promise<void>`
  - `deleteFeedbackPost(userId: string, postId: string): Promise<void>`

- [ ] **Step 1: Write the failing test**

Create `scripts/check-feedback.mts`:

```ts
// Run with: npx tsx scripts/check-feedback.mts (plain "node" can't resolve feedback.ts's extensionless import of ./profile)
import { mergeFeedbackPosts, type FeedbackPostRow } from "../app/lib/feedback.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const rows: FeedbackPostRow[] = [
  { id: "a", user_id: "user-1", author_name: "Alex", title: "Older, 2 votes", description: null, upvote_count: 2, created_at: "2026-01-01T00:00:00Z" },
  { id: "b", user_id: "user-2", author_name: "Bea", title: "Most votes", description: "detail", upvote_count: 5, created_at: "2026-01-02T00:00:00Z" },
  { id: "c", user_id: "user-1", author_name: "Alex", title: "Newer, 2 votes", description: null, upvote_count: 2, created_at: "2026-01-03T00:00:00Z" },
];

const result = mergeFeedbackPosts(rows, new Set(["b"]), "user-1");

check("sorts by upvote_count descending first", result[0].id === "b");
check("ties broken by created_at descending (newer first)", result[1].id === "c" && result[2].id === "a");
check("hasVoted is true only for the voted post", result.find((post) => post.id === "b")!.hasVoted === true);
check("hasVoted is false for posts not in the voted set", result.find((post) => post.id === "a")!.hasVoted === false && result.find((post) => post.id === "c")!.hasVoted === false);
check("isOwnPost is true when user_id matches currentUserId", result.find((post) => post.id === "a")!.isOwnPost === true && result.find((post) => post.id === "c")!.isOwnPost === true);
check("isOwnPost is false when user_id doesn't match currentUserId", result.find((post) => post.id === "b")!.isOwnPost === false);
check("field mapping: snake_case row becomes camelCase post", result.find((post) => post.id === "b")!.upvoteCount === 5 && result.find((post) => post.id === "b")!.authorName === "Bea");

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx scripts/check-feedback.mts`
Expected: fails immediately with a module-not-found error for `../app/lib/feedback.ts` (the file doesn't exist yet).

- [ ] **Step 3: Write the implementation**

Create `app/lib/feedback.ts`:

```ts
"use client";

import { getSupabaseClient } from "./profile";

export type FeedbackPost = {
  id: string;
  authorName: string;
  title: string;
  description: string | null;
  upvoteCount: number;
  createdAt: string;
  hasVoted: boolean;
  isOwnPost: boolean;
};

export type FeedbackPostRow = {
  id: string;
  user_id: string;
  author_name: string;
  title: string;
  description: string | null;
  upvote_count: number;
  created_at: string;
};

export function mergeFeedbackPosts(rows: FeedbackPostRow[], votedPostIds: Set<string>, currentUserId: string): FeedbackPost[] {
  return [...rows]
    .sort((a, b) => b.upvote_count - a.upvote_count || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((row) => ({
      id: row.id,
      authorName: row.author_name,
      title: row.title,
      description: row.description,
      upvoteCount: row.upvote_count,
      createdAt: row.created_at,
      hasVoted: votedPostIds.has(row.id),
      isOwnPost: row.user_id === currentUserId,
    }));
}

export async function loadFeedbackPosts(userId: string): Promise<FeedbackPost[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const [postsResult, votesResult] = await Promise.all([
    supabase.from("feedback_posts").select("id, user_id, author_name, title, description, upvote_count, created_at").is("deleted_at", null),
    supabase.from("feedback_votes").select("post_id").eq("user_id", userId),
  ]);
  if (postsResult.error || !postsResult.data) return [];
  const votedPostIds = new Set((votesResult.data ?? []).map((row) => row.post_id as string));
  return mergeFeedbackPosts(postsResult.data as FeedbackPostRow[], votedPostIds, userId);
}

export async function submitFeedbackPost(userId: string, authorName: string, title: string, description: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("feedback_posts").insert({ user_id: userId, author_name: authorName, title, description: description || null });
  if (error) throw error;
}

export async function toggleFeedbackVote(userId: string, postId: string, currentlyVoted: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  if (currentlyVoted) {
    const { error } = await supabase.from("feedback_votes").delete().eq("user_id", userId).eq("post_id", postId);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("feedback_votes").insert({ user_id: userId, post_id: postId });
    if (error) throw error;
  }
}

export async function deleteFeedbackPost(userId: string, postId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("feedback_posts").update({ deleted_at: new Date().toISOString() }).eq("user_id", userId).eq("id", postId);
  if (error) throw error;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx scripts/check-feedback.mts`
Expected: all `PASS:` lines, ending with `All checks passed.`

- [ ] **Step 5: Run build and lint**

Run: `npm run build`
Expected: succeeds, no type errors.

Run: `npm run lint`
Expected: same pre-existing warning count as before this task (check by running it — no NEW warnings or errors from this file).

- [ ] **Step 6: Commit**

```bash
git add app/lib/feedback.ts scripts/check-feedback.mts
git commit -m "Add feedback data-access module"
```

---

### Task 3: Feedback page and nav link

**Files:**
- Create: `app/feedback/page.tsx`
- Modify: `app/components/CardNav.tsx:14` (the "Your profile" nav group's `links` array)
- Modify: `app/globals.css` (append new rules; add one class to the existing `@media(max-width:760px)` block)

**Interfaces:**
- Consumes: `getSupabaseClient`, `loadProfile` from `../lib/profile`; `FeedbackPost`, `loadFeedbackPosts`, `submitFeedbackPost`, `toggleFeedbackVote`, `deleteFeedbackPost` from `../lib/feedback` (all from Task 2).

- [ ] **Step 1: Create the page**

Create `app/feedback/page.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MessageSquarePlus, ThumbsUp, Trash2 } from "lucide-react";
import { getSupabaseClient, loadProfile } from "../lib/profile";
import { deleteFeedbackPost, loadFeedbackPosts, submitFeedbackPost, toggleFeedbackVote, type FeedbackPost } from "../lib/feedback";
import Logo from "../components/Logo";

const sortPosts = (posts: FeedbackPost[]) =>
  [...posts].sort((a, b) => b.upvoteCount - a.upvoteCount || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

export default function FeedbackPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authorName, setAuthorName] = useState("A QScout student");
  const [posts, setPosts] = useState<FeedbackPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) { setMessage("Connect Supabase to use the feedback board."); setLoading(false); return; }
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setMessage("Sign in to view and share feedback."); setLoading(false); return; }
      setUserId(data.user.id);
      const profile = await loadProfile(data.user.id);
      if (profile?.name) setAuthorName(profile.name);
      setPosts(await loadFeedbackPosts(data.user.id));
      setLoading(false);
    });
  }, []);

  const submit = async () => {
    if (!userId || !title.trim()) return;
    setSubmitting(true);
    try {
      await submitFeedbackPost(userId, authorName, title.trim(), description.trim());
      setTitle(""); setDescription("");
      setPosts(await loadFeedbackPosts(userId));
    } catch { setMessage("We couldn't submit your feedback. Please try again."); }
    setSubmitting(false);
  };

  const vote = async (post: FeedbackPost) => {
    if (!userId) return;
    const wasVoted = post.hasVoted;
    setPosts((current) => sortPosts(current.map((item) => item.id === post.id ? { ...item, hasVoted: !wasVoted, upvoteCount: item.upvoteCount + (wasVoted ? -1 : 1) } : item)));
    try {
      await toggleFeedbackVote(userId, post.id, wasVoted);
    } catch {
      setPosts((current) => sortPosts(current.map((item) => item.id === post.id ? { ...item, hasVoted: wasVoted, upvoteCount: item.upvoteCount + (wasVoted ? 1 : -1) } : item)));
    }
  };

  const confirmDelete = async (postId: string) => {
    if (!userId) return;
    const previousPosts = posts;
    setPosts((current) => current.filter((item) => item.id !== postId));
    setPendingDeleteId(null);
    try { await deleteFeedbackPost(userId, postId); } catch { setPosts(previousPosts); }
  };

  if (loading) return <main className="settings-page"><div className="settings-loading"><p>Loading feedback…</p></div></main>;
  if (!userId) return <main className="settings-page"><div className="settings-loading"><h1>Feedback</h1><p>{message}</p><Link className="settings-back" href="/">Back to QScout</Link></div></main>;

  return <main className="settings-page">
    <div className="settings-top"><Link className="settings-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><Link href="/" aria-label="QScout home"><Logo /></Link></div>
    <section className="settings-hero"><p className="eyebrow">YOUR VOICE • FEEDBACK</p><h1>Tell us what to build next<span>✦</span></h1><p>Share an idea, or upvote what other students already suggested. The most-upvoted ideas are what we look at first.</p></section>

    <form className="settings-card feedback-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <label className="feedback-field">Title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Add dark mode" maxLength={120} required /></label>
      <label className="feedback-field">Description <em>optional</em><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Any more detail that would help us understand this idea" rows={3} maxLength={2000} /></label>
      <button className="settings-save" type="submit" disabled={submitting || !title.trim()}><MessageSquarePlus size={16} />{submitting ? "Submitting…" : "Submit feedback"}</button>
    </form>

    <section className="settings-card feedback-list">
      {posts.length === 0 && <p className="feedback-empty">No feedback yet — be the first to share an idea.</p>}
      {posts.map((post) => <article className="feedback-post" key={post.id}>
        <button type="button" className={post.hasVoted ? "feedback-vote selected" : "feedback-vote"} onClick={() => void vote(post)} aria-pressed={post.hasVoted}>
          <ThumbsUp size={14} />{post.upvoteCount}
        </button>
        <div className="feedback-post-body">
          <h3>{post.title}</h3>
          {post.description && <p>{post.description}</p>}
          <p className="feedback-post-meta">{post.authorName} · {new Date(post.createdAt).toLocaleDateString()}</p>
        </div>
        {post.isOwnPost && (pendingDeleteId === post.id
          ? <div className="feedback-delete-confirm">
              <span>Delete this post?</span>
              <button type="button" onClick={() => void confirmDelete(post.id)}>Yes, delete</button>
              <button type="button" onClick={() => setPendingDeleteId(null)}>Cancel</button>
            </div>
          : <button type="button" className="feedback-delete" onClick={() => setPendingDeleteId(post.id)} aria-label="Delete your feedback post"><Trash2 size={14} /></button>)}
      </article>)}
    </section>
  </main>;
}
```

- [ ] **Step 2: Add the nav link**

In `app/components/CardNav.tsx`, find this line (currently line 14):

```tsx
  { label: "Your profile", color: "#9D1939", links: [{ label: "Settings", href: "/settings" }, { label: "Saved", href: "/scholarships?view=saved" }, { label: "Why QScout", href: "/why-qscout" }, { label: "Terms & Privacy", href: "/legal" }] }
```

Replace it with (one new entry, `{ label: "Feedback", href: "/feedback" }`, inserted right after `"Settings"`):

```tsx
  { label: "Your profile", color: "#9D1939", links: [{ label: "Settings", href: "/settings" }, { label: "Feedback", href: "/feedback" }, { label: "Saved", href: "/scholarships?view=saved" }, { label: "Why QScout", href: "/why-qscout" }, { label: "Terms & Privacy", href: "/legal" }] }
```

- [ ] **Step 3: Add the new CSS**

Append this block to `app/globals.css` (anywhere after the existing `.settings-*` rules — it reuses several `.settings-*` classes for the page shell, so it only defines what's genuinely new):

```css
.feedback-form{gap:14px}
.feedback-field{color:var(--qc-113);display:grid;font-size:11px;font-weight:700;gap:6px}
.feedback-field em{color:var(--qc-89);font-weight:500;text-transform:none}
.feedback-field input,.feedback-field textarea{background:var(--qc-91);border:1px solid var(--qc-114);border-radius:8px;color:var(--qc-93);font:500 13px 'DM Sans';padding:10px 11px;width:100%}
.feedback-field input{height:42px}
.feedback-field textarea{resize:vertical}
.feedback-field input:focus,.feedback-field textarea:focus{border-color:var(--qc-115);outline:2px solid var(--qc-116)}
.feedback-list{display:grid;gap:16px}
.feedback-empty{color:var(--qc-89);font-size:13px;text-align:center;padding:20px 0}
.feedback-post{align-items:flex-start;border-top:1px solid var(--qc-57);display:flex;gap:14px;padding-top:16px}
.feedback-post:first-child{border-top:0;padding-top:0}
.feedback-post-body{flex:1;min-width:0}
.feedback-post-body h3{font-size:15px;margin:0 0 4px}
.feedback-post-body p{color:var(--qc-93);font-size:13px;line-height:1.5;margin:0 0 6px}
.feedback-post-meta{color:var(--qc-89);font-size:11px;margin:0}
.feedback-vote{align-items:center;background:var(--qc-86);border:1px solid var(--qc-92);border-radius:10px;color:var(--qc-90);cursor:pointer;display:flex;flex-direction:column;font:700 13px 'DM Sans';gap:2px;padding:8px 12px;transition:border-color .15s ease,transform .1s ease}
.feedback-vote:hover{border-color:var(--qc-97)}
.feedback-vote:active{transform:scale(.96)}
.feedback-vote.selected{background:var(--qc-32);border-color:var(--qc-32);color:var(--qc-11)}
.feedback-delete{align-items:center;background:transparent;border:0;border-radius:8px;color:var(--qc-89);cursor:pointer;display:inline-flex;padding:6px}
.feedback-delete:hover{background:var(--qc-125);color:var(--qc-90)}
.feedback-delete-confirm{align-items:center;display:flex;gap:8px;font-size:12px}
.feedback-delete-confirm span{color:var(--qc-89)}
.feedback-delete-confirm button{background:var(--qc-53);border:1px solid var(--qc-92);border-radius:6px;color:var(--qc-90);cursor:pointer;font-size:11px;font-weight:700;padding:6px 10px}
.feedback-delete-confirm button:first-of-type{background:var(--qc-32);border-color:var(--qc-32);color:var(--qc-11)}
```

Note: `.feedback-post-body p` and `.feedback-post-meta` both apply to the meta `<p>` — `.feedback-post-meta` must appear *after* `.feedback-post-body p` in the file (as it does above) so its narrower color/size/margin win on equal specificity by source order, without needing `!important`.

Then find the existing responsive block (currently the last line of the file, starting `@media(max-width:760px){.settings-page{...`) and add `.feedback-post{flex-direction:column}` to it — for example, immediately after the existing `.settings-top img{height:35px;width:120px}` rule, before the closing `}` of the media query:

```css
@media(max-width:760px){.settings-page{padding:20px 16px 42px}.settings-hero{padding:58px 0 26px}.settings-hero h1{font-size:39px}.settings-card{padding:19px}.settings-section-heading{display:block}.settings-grid,.settings-grid-two{grid-template-columns:1fr}.settings-footer{align-items:flex-start;flex-direction:column}.settings-save{width:100%;justify-content:center}.settings-top img{height:35px;width:120px}.feedback-post{flex-direction:column}}
```

- [ ] **Step 4: Run build and lint**

Run: `npm run build`
Expected: succeeds, no type errors, `/feedback` appears in the route list.

Run: `npm run lint`
Expected: same pre-existing warning count as before this task — no new warnings or errors.

- [ ] **Step 5: Manual verification**

Follow the design spec's manual verification steps 1-7 (`docs/superpowers/specs/2026-08-30-feedback-board-design.md`): submit posts as one account, upvote/toggle-vote as a second account, confirm sort order updates, delete your own post and confirm it disappears everywhere, confirm the deleted row still exists with `deleted_at` set in the Supabase dashboard, confirm signed-out visitors see a message instead of the board, confirm the new "Feedback" nav link works. This needs the Task 1 schema actually applied to a live Supabase project first (see Task 1's note) — if that hasn't happened yet, note it instead of skipping the rest silently.

- [ ] **Step 6: Commit**

```bash
git add app/feedback/page.tsx app/components/CardNav.tsx app/globals.css
git commit -m "Add feedback board page and nav link"
```
