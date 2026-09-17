# Account-Scoped Tour Seen-State Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the guided product tour's "has this account seen it" state live on the Supabase `profiles` row instead of only in browser `localStorage`, so it reliably auto-fires once per account on both `/` and `/scholarships`, even in a browser that previously saw the tour for a different (e.g. deleted-and-recreated) account.

**Architecture:** Two new `profiles` boolean columns are the source of truth for signed-in users. `ProductTour` gains two optional, backward-compatible props (`seenOverride`, `onSeenChange`) so its existing `localStorage`-only behavior is preserved for anyone who doesn't pass them (i.e. signed-out visitors to `/scholarships`). Each page wires its own account-state loading and passes the props once the account's flag is known.

**Tech Stack:** Next.js 15 App Router, React 19 client components, Supabase (Postgres + JS client), TypeScript. No test framework is installed (`package.json` has no test runner) — this repo's established pattern for DB-touching/UI-timing changes is `npm run build` + `npm run lint` type-checking plus manual browser verification (see `CLAUDE.md`'s own verification checklist), not fabricated unit tests. Follow that pattern here rather than inventing a test harness.

## Global Constraints

- `supabase/schema.sql` changes are never auto-applied — must be manually run against the live Supabase project's SQL editor, same as every other schema change in this repo.
- `app/lib/profile.ts`'s `saveProfile` (the full-profile upsert used by onboarding and Settings) must **not** write the two new tour columns — Settings' local profile object won't carry them, so including them there would silently reset an already-seen tour back to unseen on every Settings save.
- `ProductTour.tsx`'s new props must be optional and default to today's behavior when omitted (no breaking change to a component with two existing call sites).
- Don't touch tour content, step targeting, or the manual "Show me around" replay button (`restart()`) — only the auto-start trigger's data source changes.

---

## File Structure

- Modify `supabase/schema.sql` — two new columns on `profiles`.
- Modify `app/lib/profile.ts` — `StudentProfile` type gains two fields, `loadProfile` populates them, new `markTourSeen` export.
- Modify `app/components/ProductTour.tsx` — two new optional props change the auto-start decision and `finish()`.
- Modify `app/page.tsx` — wires `seenOverride`/`onSeenChange` for the home tour.
- Modify `app/scholarships/page.tsx` — wires the same for the scholarships tour, plus the signed-out/loading three-way gate.

No new files.

---

### Task 1: `profiles` schema columns

**Files:**
- Modify: `supabase/schema.sql:23` (immediately after the existing `profile_nudge_emails_enabled` line)

**Interfaces:**
- Produces: two Postgres columns, `tour_seen_home boolean not null default false` and `tour_seen_scholarships boolean not null default false`, on `profiles`. Task 2 reads/writes these.

- [ ] **Step 1: Add the two columns**

In `supabase/schema.sql`, immediately after this existing line (currently line 23):

```sql
alter table profiles add column if not exists profile_nudge_emails_enabled boolean not null default true;
```

add:

```sql
alter table profiles add column if not exists tour_seen_home boolean not null default false;
alter table profiles add column if not exists tour_seen_scholarships boolean not null default false;
```

- [ ] **Step 2: Verify the RLS coverage self-check still passes**

Run: `node scripts/check-schema-rls-coverage.mts`
Expected: passes with no new failures — this script statically asserts every table has RLS enabled and a scoped policy; `profiles` already has one and these are just new columns on it, not a new table.

- [ ] **Step 3: Commit**

```bash
git add supabase/schema.sql
git commit -m "$(cat <<'EOF'
Add tour_seen_home/tour_seen_scholarships columns to profiles

Lets the guided tour's seen-state live on the account instead of only in
browser localStorage, so recreating an account in the same browser doesn't
permanently suppress its tour.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

**Note for whoever deploys this:** this migration must still be run by hand against the live Supabase project's SQL editor — nothing in this repo applies `supabase/schema.sql` automatically. Until it's run, `markTourSeen` (Task 2) will fail (column not found) and fail silently by design (see Task 2) — the tour will just keep re-showing, not break anything.

---

### Task 2: `app/lib/profile.ts` — tour fields and `markTourSeen`

**Files:**
- Modify: `app/lib/profile.ts:5-21` (`StudentProfile` type)
- Modify: `app/lib/profile.ts:33-55` (`loadProfile`)
- Modify: `app/lib/profile.ts` (add new export near the end of the file, after `saveProfile`)

**Interfaces:**
- Consumes: nothing new (uses the existing `getSupabaseClient()` already in this file).
- Produces:
  - `StudentProfile.tourSeenHome?: boolean`
  - `StudentProfile.tourSeenScholarships?: boolean`
  - `loadProfile(userId: string): Promise<StudentProfile | null>` — now also populates the two fields above.
  - `markTourSeen(userId: string, tour: "home" | "scholarships"): Promise<void>` — new export. Tasks 4 and 5 call this.

- [ ] **Step 1: Add the two fields to `StudentProfile`**

In `app/lib/profile.ts`, the current type (lines 5-21):

```ts
export type StudentProfile = {
  name: string;
  university: string;
  program: string;
  year: string;
  interests: string[];
  skills: string[];
  opportunityTypes: string[];
  studyStage?: string;
  academicStanding?: string;
  financialNeed?: string;
  residency?: string;
  eligibilityGroups?: string[];
  fundingAmount?: string;
  deadlineRemindersEnabled?: boolean;
  profileNudgeEmailsEnabled?: boolean;
};
```

becomes:

```ts
export type StudentProfile = {
  name: string;
  university: string;
  program: string;
  year: string;
  interests: string[];
  skills: string[];
  opportunityTypes: string[];
  studyStage?: string;
  academicStanding?: string;
  financialNeed?: string;
  residency?: string;
  eligibilityGroups?: string[];
  fundingAmount?: string;
  deadlineRemindersEnabled?: boolean;
  profileNudgeEmailsEnabled?: boolean;
  tourSeenHome?: boolean;
  tourSeenScholarships?: boolean;
};
```

- [ ] **Step 2: Populate the fields in `loadProfile`**

The current return object in `loadProfile` (lines 38-54):

```ts
  return {
    name: titleCase(data.display_name ?? ""),
    university: data.university,
    program: data.program ?? "",
    year: data.year_of_study?.toString() ?? "",
    interests: data.career_interests ?? [],
    skills: data.skills ?? [],
    opportunityTypes: [],
    studyStage: data.study_stage ?? undefined,
    academicStanding: data.academic_standing ?? undefined,
    financialNeed: data.financial_need ?? undefined,
    residency: data.residency ?? undefined,
    eligibilityGroups: data.eligibility_groups ?? [],
    fundingAmount: data.funding_amount ?? undefined,
    deadlineRemindersEnabled: data.deadline_reminders_enabled ?? true,
    profileNudgeEmailsEnabled: data.profile_nudge_emails_enabled ?? true,
  };
```

becomes:

```ts
  return {
    name: titleCase(data.display_name ?? ""),
    university: data.university,
    program: data.program ?? "",
    year: data.year_of_study?.toString() ?? "",
    interests: data.career_interests ?? [],
    skills: data.skills ?? [],
    opportunityTypes: [],
    studyStage: data.study_stage ?? undefined,
    academicStanding: data.academic_standing ?? undefined,
    financialNeed: data.financial_need ?? undefined,
    residency: data.residency ?? undefined,
    eligibilityGroups: data.eligibility_groups ?? [],
    fundingAmount: data.funding_amount ?? undefined,
    deadlineRemindersEnabled: data.deadline_reminders_enabled ?? true,
    profileNudgeEmailsEnabled: data.profile_nudge_emails_enabled ?? true,
    tourSeenHome: data.tour_seen_home ?? false,
    tourSeenScholarships: data.tour_seen_scholarships ?? false,
  };
```

- [ ] **Step 3: Add `markTourSeen`**

At the end of `app/lib/profile.ts`, after the closing brace of `saveProfile`, add:

```ts
// Fire-and-forget: called from a UI transition (the tour closing) with no error-display
// path. Worst case on failure is the tour auto-showing once more than ideal on a later
// visit, which is harmless -- so this logs rather than throwing.
export async function markTourSeen(userId: string, tour: "home" | "scholarships"): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const column = tour === "home" ? "tour_seen_home" : "tour_seen_scholarships";
  const { error } = await supabase.from("profiles").update({ [column]: true }).eq("id", userId);
  if (error) console.error("Failed to persist tour-seen state", error);
}
```

- [ ] **Step 4: Type-check**

Run: `npm run build`
Expected: succeeds with no new TypeScript errors. (This will also surface any other file that constructs a `StudentProfile` object without the two new optional fields — that's fine, they're optional, but confirm the build has no unrelated failures before continuing.)

- [ ] **Step 5: Lint**

Run: `npm run lint`
Expected: no new warnings/errors in `app/lib/profile.ts`.

- [ ] **Step 6: Commit**

```bash
git add app/lib/profile.ts
git commit -m "$(cat <<'EOF'
Add tour-seen fields to StudentProfile and markTourSeen helper

loadProfile now surfaces tour_seen_home/tour_seen_scholarships from the
profiles row; markTourSeen is a scoped single-column update (like
setApplicationStatus in saved-scholarships.ts) kept deliberately separate
from saveProfile's full-profile upsert, which Settings/onboarding call
without these fields.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: `ProductTour.tsx` — `seenOverride` and `onSeenChange` props

**Files:**
- Modify: `app/components/ProductTour.tsx:11` (props type)
- Modify: `app/components/ProductTour.tsx:25` (component signature)
- Modify: `app/components/ProductTour.tsx:38-45` (auto-start effect)
- Modify: `app/components/ProductTour.tsx:47-55` (`finish`)

**Interfaces:**
- Consumes: nothing new.
- Produces: `ProductTourProps.seenOverride?: boolean`, `ProductTourProps.onSeenChange?: () => void`. Tasks 4 and 5 pass these when rendering `<ProductTour>`.

- [ ] **Step 1: Extend the props type and destructure**

Current (lines 9-25):

```ts
// `autoStart` defaults to true; pass false to suppress the first-visit auto-open (e.g. when the page
// was deep-linked into and is already doing its own scroll/highlight work) without disabling the tour.
type ProductTourProps = { steps: TourStep[]; storageKey: string; autoStart?: boolean };
```

becomes:

```ts
// `autoStart` defaults to true; pass false to suppress the first-visit auto-open (e.g. when the page
// was deep-linked into and is already doing its own scroll/highlight work) without disabling the tour.
// `seenOverride`, when defined, is the authoritative "has this account seen the tour" signal and
// replaces the localStorage read for the auto-start decision (true skips auto-start; false forces it
// even if a stale localStorage entry from a previous account in this browser says "seen"). Leave it
// undefined for today's browser-only localStorage behavior (e.g. a signed-out visitor).
// `onSeenChange`, when provided, fires alongside the existing localStorage write in `finish()` --
// i.e. only when the tour is actually being marked seen -- so a caller can persist that to an account.
type ProductTourProps = { steps: TourStep[]; storageKey: string; autoStart?: boolean; seenOverride?: boolean; onSeenChange?: () => void };
```

And the component signature (line 25):

```ts
export function ProductTour({ steps, storageKey, autoStart = true }: ProductTourProps) {
```

becomes:

```ts
export function ProductTour({ steps, storageKey, autoStart = true, seenOverride, onSeenChange }: ProductTourProps) {
```

- [ ] **Step 2: Update the auto-start effect**

Current (lines 38-45):

```ts
  useEffect(() => {
    if (!autoStart) return;
    try {
      if (!localStorage.getItem(storageKey)) setActive(true);
    } catch {
      // localStorage unavailable (e.g. private browsing) -- skip auto-start, "Show me around" still works
    }
  }, [storageKey, autoStart]);
```

becomes:

```ts
  useEffect(() => {
    if (!autoStart) return;
    if (seenOverride === true) return;
    if (seenOverride === false) { setActive(true); return; }
    try {
      if (!localStorage.getItem(storageKey)) setActive(true);
    } catch {
      // localStorage unavailable (e.g. private browsing) -- skip auto-start, "Show me around" still works
    }
  }, [storageKey, autoStart, seenOverride]);
```

- [ ] **Step 3: Update `finish()`**

Current (lines 47-55):

```ts
  const finish = (markSeen = true) => {
    setActive(false);
    setStepIndex(0);
    setRect(null);
    if (markSeen) {
      try { localStorage.setItem(storageKey, "true"); } catch { /* best-effort */ }
    }
    triggerButtonRef.current?.focus();
  };
```

becomes:

```ts
  const finish = (markSeen = true) => {
    setActive(false);
    setStepIndex(0);
    setRect(null);
    if (markSeen) {
      try { localStorage.setItem(storageKey, "true"); } catch { /* best-effort */ }
      onSeenChange?.();
    }
    triggerButtonRef.current?.focus();
  };
```

- [ ] **Step 4: Type-check and lint**

Run: `npm run build && npm run lint`
Expected: both succeed. Both existing call sites (`app/page.tsx`, `app/scholarships/page.tsx`) omit the two new props at this point in the plan, which is valid since they're optional — confirm no error there.

- [ ] **Step 5: Manual verification (no test framework exists for this component)**

Run `npm run dev`, open the home page in a browser signed in with a profile whose tour hasn't been seen:
1. Confirm the tour still auto-opens (this exercises the `seenOverride === undefined` fallback path, unchanged from before).
2. Click "Show me around" mid-tour, confirm it still restarts and steps through normally (verifies `restart()` — untouched by this task — still works).
3. Open browser devtools console, confirm no new errors.

- [ ] **Step 6: Commit**

```bash
git add app/components/ProductTour.tsx
git commit -m "$(cat <<'EOF'
Add seenOverride/onSeenChange props to ProductTour

Both are optional and no-op when omitted, so the two existing call sites
keep working unchanged until the next tasks wire them up. seenOverride lets
a caller supply an account-scoped seen-state instead of trusting
localStorage alone; onSeenChange lets a caller persist that state back.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Wire the home tour (`app/page.tsx`)

**Files:**
- Modify: `app/page.tsx:13` (import)
- Modify: `app/page.tsx:148` (`<ProductTour>` render)

**Interfaces:**
- Consumes: `markTourSeen` from `app/lib/profile.ts` (Task 2), `seenOverride`/`onSeenChange` props from `app/components/ProductTour.tsx` (Task 3).
- Produces: nothing consumed elsewhere.

- [ ] **Step 1: Import `markTourSeen`**

Current import (line 13):

```ts
import { getSupabaseClient, loadProfile, saveProfile, type StudentProfile } from "./lib/profile";
```

becomes:

```ts
import { getSupabaseClient, loadProfile, markTourSeen, saveProfile, type StudentProfile } from "./lib/profile";
```

- [ ] **Step 2: Pass the new props**

Current (line 148):

```tsx
        <div className="feed-title"><div><h2>Your scholarship dashboard</h2></div><ProductTour steps={HOME_TOUR_STEPS} storageKey="qscout-tour-seen-home" /></div>
```

becomes:

```tsx
        <div className="feed-title"><div><h2>Your scholarship dashboard</h2></div><ProductTour steps={HOME_TOUR_STEPS} storageKey="qscout-tour-seen-home" seenOverride={profile.tourSeenHome ?? false} onSeenChange={() => markTourSeen(user.id, "home")} /></div>
```

`profile` and `user` are both already in scope at this point in the file (the surrounding block only renders once `profile` is truthy, and `user` is truthy by the same point — see the `if (!user)` / `if (!profile)` guards above it).

- [ ] **Step 3: Type-check and lint**

Run: `npm run build && npm run lint`
Expected: both succeed.

- [ ] **Step 4: Manual verification**

Run `npm run dev`:
1. Sign up with a fresh test account, complete onboarding. Confirm the home tour auto-fires immediately (this is `profile.tourSeenHome` being `undefined` right after `completeOnboarding`'s client-built object, falling back to `false`).
2. Finish or close the tour. Reload the page. Confirm it does **not** auto-fire again (this is `markTourSeen` having written `tour_seen_home = true`, then `loadProfile` reading it back as `true` on reload).
3. In the Supabase dashboard's table editor, confirm the test account's `profiles` row has `tour_seen_home = true`.
   - **If this step fails because the column doesn't exist:** the Task 1 migration hasn't been run against this Supabase project yet — run it in the SQL editor before continuing.

- [ ] **Step 5: Commit**

```bash
git add app/page.tsx
git commit -m "$(cat <<'EOF'
Make the home tour's auto-start account-scoped

seenOverride now comes from profile.tourSeenHome instead of localStorage
alone, and onSeenChange persists it via markTourSeen -- so the tour
reliably auto-fires once per account, not once per browser.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Wire the scholarships tour (`app/scholarships/page.tsx`)

**Files:**
- Modify: `app/scholarships/page.tsx:9` (import)
- Modify: `app/scholarships/page.tsx:157-159` (add state)
- Modify: `app/scholarships/page.tsx:221-227` (auth effect — set `authChecked`)
- Modify: `app/scholarships/page.tsx:236-243` (profile effect — set `tourSeenScholarships`)
- Modify: `app/scholarships/page.tsx:362` (`<ProductTour>` render)

**Interfaces:**
- Consumes: `markTourSeen` from `app/lib/profile.ts` (Task 2), `seenOverride`/`onSeenChange` props from `app/components/ProductTour.tsx` (Task 3).
- Produces: nothing consumed elsewhere.

- [ ] **Step 1: Import `markTourSeen`**

Current (line 9):

```ts
import { getSupabaseClient, loadProfile, readJson } from "../lib/profile";
```

becomes:

```ts
import { getSupabaseClient, loadProfile, markTourSeen, readJson } from "../lib/profile";
```

- [ ] **Step 2: Add the two new pieces of state**

Current (lines 157-159):

```tsx
  const [userId, setUserId] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [actionHint, setActionHint] = useState<{ key: string; type: "signin" | "error" } | null>(null);
```

becomes:

```tsx
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [tourSeenScholarships, setTourSeenScholarships] = useState<boolean | null>(null); // null = signed out, or account flag not yet loaded
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [actionHint, setActionHint] = useState<{ key: string; type: "signin" | "error" } | null>(null);
```

- [ ] **Step 3: Set `authChecked` once auth resolves**

Current (lines 221-227):

```tsx
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id ?? null));
    return () => subscription.unsubscribe();
  }, []);
```

becomes:

```tsx
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) { setAuthChecked(true); return; }
    supabase.auth.getUser().then(({ data }) => { setUserId(data.user?.id ?? null); setAuthChecked(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id ?? null));
    return () => subscription.unsubscribe();
  }, []);
```

(The `if (!supabase)` branch now also sets `authChecked = true` — without Supabase configured, `userId` will permanently be `null`, i.e. "signed out," so the tour gate must not wait forever on it.)

- [ ] **Step 4: Set `tourSeenScholarships` from the existing profile-loading effect**

Current (lines 236-243):

```tsx
  useEffect(() => {
    if (!userId) return;
    loadProfile(userId).then((profile) => {
      if (!profile) return;
      setContext((current) => ({ ...current, ...profile, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
      try { window.sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify(profile)); } catch { /* keep in-memory context only */ }
    });
  }, [userId]);
```

becomes:

```tsx
  useEffect(() => {
    if (!userId) { setTourSeenScholarships(null); return; }
    loadProfile(userId).then((profile) => {
      if (!profile) return;
      setContext((current) => ({ ...current, ...profile, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
      setTourSeenScholarships(profile.tourSeenScholarships ?? false);
      try { window.sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify(profile)); } catch { /* keep in-memory context only */ }
    });
  }, [userId]);
```

- [ ] **Step 5: Compute the readiness gate and pass the new props**

Current (line 362, the relevant fragment):

```tsx
<ProductTour steps={SCHOLARSHIPS_TOUR_STEPS} storageKey="qscout-tour-seen-scholarships" autoStart={!hasHighlightParam} />
```

Immediately before the `return` statement that contains this JSX (i.e. alongside the other derived values computed in the component body, such as `hasHighlightParam` itself), add:

```tsx
  const tourReady = authChecked && (!userId || tourSeenScholarships !== null);
```

Then change the `<ProductTour>` render to:

```tsx
<ProductTour steps={SCHOLARSHIPS_TOUR_STEPS} storageKey="qscout-tour-seen-scholarships" autoStart={!hasHighlightParam && tourReady} seenOverride={userId ? tourSeenScholarships ?? undefined : undefined} onSeenChange={() => { if (userId) markTourSeen(userId, "scholarships"); }} />
```

- [ ] **Step 6: Type-check and lint**

Run: `npm run build && npm run lint`
Expected: both succeed.

- [ ] **Step 7: Manual verification**

Run `npm run dev`:
1. As a signed-out visitor, open `/scholarships` in a browser with no `qscout-tour-seen-scholarships` localStorage entry. Confirm the tour still auto-fires (exercises the `seenOverride={undefined}` / `localStorage`-fallback path for signed-out visitors).
2. Sign in with the same test account used in Task 4 (which hasn't seen the scholarships tour yet — only the home tour). Navigate to `/scholarships`. Confirm the tour auto-fires.
3. Finish or close it. Reload `/scholarships`. Confirm it does not auto-fire again.
4. **Regression test for the original bug:** delete that test account, create a brand-new one in the *same browser* (same `localStorage`, which by now has both `qscout-tour-seen-home` and `qscout-tour-seen-scholarships` set from steps above). Complete onboarding, then visit `/scholarships`. Confirm both tours auto-fire again for the new account, despite the stale `localStorage` entries — this is the fix.
5. Open `/scholarships?highlight=<some-id>&highlightKind=static` (or trigger a chat-assistant deep link). Confirm the tour does **not** auto-open on top of the highlight/scroll behavior (unchanged `!hasHighlightParam` gate still composes correctly with the new `tourReady` gate).

- [ ] **Step 8: Commit**

```bash
git add app/scholarships/page.tsx
git commit -m "$(cat <<'EOF'
Make the scholarships tour's auto-start account-scoped

Adds authChecked + tourSeenScholarships state so the tour waits until the
account's real seen-flag is known before deciding whether to auto-start,
instead of racing ahead on localStorage alone. Signed-out visitors keep
the existing localStorage-only fallback.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Final full verification

**Files:** none (verification only).

- [ ] **Step 1: Full build, lint, and diff-whitespace check**

Run:
```bash
npm run build
npm run lint
git diff --check
```
Expected: all three succeed with no errors.

- [ ] **Step 2: Re-run the schema self-check**

Run: `node scripts/check-schema-rls-coverage.mts`
Expected: passes.

- [ ] **Step 3: End-to-end manual walkthrough**

With a live Supabase project that has had the Task 1 migration applied:
1. Fresh account sign-up → onboarding → confirm home tour auto-fires, finish it.
2. Navigate to `/scholarships` → confirm scholarships tour auto-fires, finish it.
3. Reload both pages → confirm neither tour auto-fires again.
4. Delete the account, create a new one in the same browser → confirm both tours auto-fire again for the new account on first visit to each page.
5. Sign out, visit `/scholarships` as a guest → confirm the tour still works via the `localStorage` fallback and doesn't error.
6. Check the browser console throughout for unexpected errors (in particular, watch for a `markTourSeen` failure log if the migration wasn't actually applied — see Task 1's note).

- [ ] **Step 4: No commit needed for this task** (verification only; nothing to stage).
