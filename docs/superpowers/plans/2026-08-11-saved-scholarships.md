# Saved Scholarships + Deadlines Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a signed-in student bookmark any scholarship (static or live-catalogue), see all their saved awards in one place, and see a best-effort deadline pulled from each award's own published text.

**Architecture:** A new Supabase table (`saved_scholarships`) stores only `(user_id, award_kind, award_id)` references — no content is duplicated, so saved catalogue awards always resolve to current, live text. A new client module (`app/lib/saved-scholarships.ts`) mirrors the existing `app/lib/profile.ts` pattern for loading/saving. A new pure-function module (`app/lib/deadline.ts`) extracts a best-effort deadline phrase from an award's own text via regex, returning `null` when it can't find a confident match. `app/scholarships/page.tsx` gets a bookmark toggle on every card, auth wiring copied from the existing pattern in `app/settings/page.tsx`, and a fifth "Saved" tab that filters to saved awards, sorts them by extracted deadline, and shows a placeholder for any saved award that's no longer in the live catalogue.

**Tech Stack:** Next.js 15 App Router, React 19, `@supabase/supabase-js` (already a dependency), TypeScript. No new dependencies.

## Global Constraints

- No new npm dependencies.
- No new automated test framework — verification is via `npm run build`, `npx tsc --noEmit`, targeted `node -e` checks for pure regex logic, and manual/browser checks (`npm run lint` is broken repo-wide for unrelated pre-existing reasons and is skipped, consistent with prior work in this repo).
- Never invent a deadline: `extractDeadline` must return `null` (not a guess) when it can't find confident deadline phrasing in an award's own text, and the UI must render nothing in that case.
- The deadline line must appear **only** inside the Saved tab, never on cards in Recommended/All routes/Strong matches/Needs review — the general card meta line was deliberately removed earlier and must not be reintroduced.
- `/scholarships` must keep working fully for signed-out visitors; only the save/unsave action requires sign-in.
- Reuse `getSupabaseClient()` from `app/lib/profile.ts` rather than creating a second Supabase client instance.
- Saved-award references use `award_kind`/`award_id` values that exactly match the existing `EligibilityPayload.kind`/`id` fields already used elsewhere in `app/scholarships/page.tsx` (`"static"` + a `ScholarshipDefinition.id`, or `"catalogue"` + a `CatalogueAward.id`).

---

## File Structure

- Modify: `supabase/schema.sql` — add the `saved_scholarships` table + RLS policy.
- Create: `app/lib/saved-scholarships.ts` — Supabase load/save/unsave for a user's saved award references.
- Create: `app/lib/deadline.ts` — `extractDeadline` (best-effort deadline phrase from award text) and `deadlineSortKey` (sortable numeric key for that phrase).
- Modify: `app/scholarships/page.tsx` — bookmark toggle on `ScholarshipCard`/`CatalogueCard`, auth state, sign-in prompt, and the new Saved tab.

---

### Task 1: Database schema + Supabase client module

**Files:**
- Modify: `supabase/schema.sql` (append to end of file)
- Create: `app/lib/saved-scholarships.ts`

**Interfaces:**
- Produces: `SavedAwardRef = { kind: "static" | "catalogue"; id: string }`; `loadSavedAwards(userId: string): Promise<SavedAwardRef[]>`; `saveAward(userId: string, kind: SavedAwardRef["kind"], id: string): Promise<void>`; `unsaveAward(userId: string, kind: SavedAwardRef["kind"], id: string): Promise<void>`. Later tasks import all four from `../lib/saved-scholarships`.

- [ ] **Step 1: Add the table to `supabase/schema.sql`**

Append to the end of `supabase/schema.sql` (the file currently ends with `create policy "users manage own feedback" on opportunity_feedback for all using (auth.uid() = user_id);`):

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

- [ ] **Step 2: Apply the migration to the connected Supabase project**

This repo has no Supabase CLI configured (only `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`), so schema changes are applied manually, the same way CLAUDE.md already documents for this project. This step requires a human with dashboard access to the project referenced by `NEXT_PUBLIC_SUPABASE_URL` in `.env.local` — **do not attempt to log into the Supabase dashboard as an autonomous step**; ask the human running this plan to paste the Step 1 SQL into their Supabase project's SQL Editor and run it, then confirm back before continuing. If you are a human running this plan yourself, do that now.

- [ ] **Step 3: Create the client module**

Create `app/lib/saved-scholarships.ts`:

```ts
"use client";

import { getSupabaseClient } from "./profile";

export type SavedAwardRef = { kind: "static" | "catalogue"; id: string };

export async function loadSavedAwards(userId: string): Promise<SavedAwardRef[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase.from("saved_scholarships").select("award_kind, award_id").eq("user_id", userId);
  if (error || !data) return [];
  return data.map((row) => ({ kind: row.award_kind as SavedAwardRef["kind"], id: row.award_id as string }));
}

export async function saveAward(userId: string, kind: SavedAwardRef["kind"], id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("saved_scholarships").upsert({ user_id: userId, award_kind: kind, award_id: id }, { onConflict: "user_id,award_kind,award_id" });
  if (error) throw error;
}

export async function unsaveAward(userId: string, kind: SavedAwardRef["kind"], id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("saved_scholarships").delete().eq("user_id", userId).eq("award_kind", kind).eq("award_id", id);
  if (error) throw error;
}
```

Note the asymmetry with `app/lib/profile.ts`'s `saveProfile` (which throws when Supabase isn't configured at all): here, `saveAward`/`unsaveAward` silently no-op when `getSupabaseClient()` returns `null` (Supabase not configured — nothing to revert in the UI), but **do** throw on a real Postgres/RLS error (e.g. the migration from Step 2 hasn't been applied yet, or the request is rejected) so that Task 3's optimistic-UI code can catch it and revert.

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add supabase/schema.sql app/lib/saved-scholarships.ts
git commit -m "$(cat <<'EOF'
Add saved_scholarships table and client module

Stores only (user_id, award_kind, award_id) references, not award
content, so a saved catalogue award always resolves to its current
live text rather than a stale snapshot. Mirrors the existing
getSupabaseClient()/error-handling pattern from app/lib/profile.ts.
EOF
)"
```

---

### Task 2: Deadline extraction

**Files:**
- Create: `app/lib/deadline.ts`

**Interfaces:**
- Produces: `extractDeadline(text: string): string | null`; `deadlineSortKey(deadlineText: string | null): number`. Task 4 imports both from `../lib/deadline`.

- [ ] **Step 1: Create the module**

Create `app/lib/deadline.ts`:

```ts
const monthOrder = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export function extractDeadline(text: string): string | null {
  const match = text.match(/(?:deadline|due|no later than|by)\s*:?\s*((?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?:st|nd|rd|th)?)/i);
  return match ? match[1] : null;
}

export function deadlineSortKey(deadlineText: string | null): number {
  if (!deadlineText) return Infinity;
  const match = deadlineText.toLowerCase().match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})/);
  if (!match) return Infinity;
  const monthIndex = monthOrder.indexOf(match[1]);
  const day = Number(match[2]);
  return monthIndex * 31 + day;
}
```

This intentionally only recognizes "Month Day" phrasing (e.g. "October 31"), which is the format used throughout the award text already seen in this project (numeric date formats like "10/31" were not observed in any real Queen's award description during this project's earlier research). `extractDeadline` returns `null` — never a guessed date — whenever the text doesn't contain one of the trigger words (`deadline`, `due`, `no later than`, `by`) immediately followed by a recognizable month-day phrase.

- [ ] **Step 2: Verify the regex against real award text**

This project has no test runner, so verify with a direct Node check using the same logic (regex literals need no TypeScript compilation):

```bash
node -e '
const cases = [
  ["Applications are to be made to the Office of the University Registrar, Financial Aid and Awards by October 31.", "October 31"],
  ["A separate graduate scholarship application is required, with the deadline set by the department or program.", null],
  ["Nominations must be submitted no later than March 1 to be considered.", "March 1"],
  ["This is an automatic award — no separate application is required.", null],
];
const re = /(?:deadline|due|no later than|by)\s*:?\s*((?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?:st|nd|rd|th)?)/i;
for (const [text, expected] of cases) {
  const match = text.match(re);
  const actual = match ? match[1] : null;
  console.log(actual === expected ? "PASS" : `FAIL: expected ${expected}, got ${actual}`, "-", text.slice(0, 40));
}
'
```

Expected: all four lines print `PASS`. If any print `FAIL`, adjust the regex in `app/lib/deadline.ts` until all four pass, then re-run this check.

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add app/lib/deadline.ts
git commit -m "$(cat <<'EOF'
Add best-effort deadline extraction

extractDeadline pulls a "Month Day" deadline phrase out of an award's
own published text and returns null when it can't find a confident
match, rather than guessing. deadlineSortKey turns that phrase into a
sortable number so the Saved tab can order by soonest-due-first.
EOF
)"
```

---

### Task 3: Bookmark toggle wired to auth

**Files:**
- Modify: `app/scholarships/page.tsx`

**Interfaces:**
- Consumes: `getSupabaseClient` from `../lib/profile` (already exported); `loadSavedAwards`, `saveAward`, `unsaveAward`, `SavedAwardRef` from `../lib/saved-scholarships` (Task 1).
- Produces: page-level `userId: string | null` and `savedKeys: Set<string>` state, a module-level `savedKey(kind, id): string` helper, and a `toggleSave(kind, id): void` handler — all consumed by Task 4. `ScholarshipCard` and `CatalogueCard` each gain `saved: boolean` and `onToggleSave: () => void` props.

- [ ] **Step 1: Add the `Bookmark` icon import**

Find:

```ts
import { ArrowLeft, Check, ChevronDown, CircleHelp, ExternalLink, Sparkles } from "lucide-react";
```

Replace with:

```ts
import { ArrowLeft, Bookmark, Check, ChevronDown, CircleHelp, ExternalLink, Sparkles } from "lucide-react";
```

- [ ] **Step 2: Import the auth/saved-scholarships helpers**

Find:

```ts
import SilkBackground from "../components/SilkBackground";
```

Replace with:

```ts
import SilkBackground from "../components/SilkBackground";
import { getSupabaseClient } from "../lib/profile";
import { loadSavedAwards, saveAward, unsaveAward } from "../lib/saved-scholarships";
```

- [ ] **Step 3: Add the `savedKey` helper**

Find:

```ts
function statusText(status: EvaluationStatus) {
```

Replace with:

```ts
function savedKey(kind: "static" | "catalogue", id: string) {
  return `${kind}:${id}`;
}

function statusText(status: EvaluationStatus) {
```

- [ ] **Step 4: Add `saved`/`onToggleSave` to `ScholarshipCard`**

Find:

```tsx
function ScholarshipCard({ scholarship, answers, onAnswer }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];

  return <article className={`scholarship-match-card ${evaluation.status}`}>
    <div className="scholarship-match-card-top">
      <div><span className="scholarship-page-label">{scholarship.label}</span><h3>{scholarship.title}</h3><p>{scholarship.summary}</p></div>
      <span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span>
    </div>
```

Replace with:

```tsx
function ScholarshipCard({ scholarship, answers, onAnswer, saved, onToggleSave }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];

  return <article className={`scholarship-match-card ${evaluation.status}`}>
    <div className="scholarship-match-card-top">
      <div><span className="scholarship-page-label">{scholarship.label}</span><h3>{scholarship.title}</h3><p>{scholarship.summary}</p></div>
      <div className="scholarship-match-card-actions">
        <button type="button" className={`scholarship-save-toggle${saved ? " saved" : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button>
        <span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span>
      </div>
    </div>
```

- [ ] **Step 5: Add `saved`/`onToggleSave` to `CatalogueCard`**

Find:

```tsx
function CatalogueCard({ award, context, answers, onAnswer }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const extractedApplicationHint = award.details.match(/(?:application|apply|applications|submit|nomination)[^.]{0,180}/i)?.[0];
  const applicationHint = extractedApplicationHint ?? (award.applicationRequired
    ? "Application instructions are included in the award details shown below."
    : "This is an automatic award — Queen's considers you without a separate application.");
  const requirementSentences = award.details.split(/(?<=[.!?])\s+/).filter(Boolean);

  return <article className={`scholarship-match-card catalogue-award ${evaluation.status}`}>
    <div className="scholarship-match-card-top"><div><span className="scholarship-page-label">{award.section}</span><h3>{award.title}</h3><p>{requirementSentences.slice(0, 2).join(" ")}</p></div><span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span></div>
```

Replace with:

```tsx
function CatalogueCard({ award, context, answers, onAnswer, saved, onToggleSave }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const extractedApplicationHint = award.details.match(/(?:application|apply|applications|submit|nomination)[^.]{0,180}/i)?.[0];
  const applicationHint = extractedApplicationHint ?? (award.applicationRequired
    ? "Application instructions are included in the award details shown below."
    : "This is an automatic award — Queen's considers you without a separate application.");
  const requirementSentences = award.details.split(/(?<=[.!?])\s+/).filter(Boolean);

  return <article className={`scholarship-match-card catalogue-award ${evaluation.status}`}>
    <div className="scholarship-match-card-top"><div><span className="scholarship-page-label">{award.section}</span><h3>{award.title}</h3><p>{requirementSentences.slice(0, 2).join(" ")}</p></div><div className="scholarship-match-card-actions"><button type="button" className={`scholarship-save-toggle${saved ? " saved" : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button><span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span></div></div>
```

- [ ] **Step 6: Add auth and saved-awards state + effects**

Find:

```ts
  const [catalogueFetchedAt, setCatalogueFetchedAt] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
```

Replace with:

```ts
  const [catalogueFetchedAt, setCatalogueFetchedAt] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [needsSignInPrompt, setNeedsSignInPrompt] = useState(false);
```

Find:

```ts
  useEffect(() => {
    const requestedView = new URLSearchParams(window.location.search).get("view");
    if (requestedView === "all" || requestedView === "matches" || requestedView === "review" || requestedView === "recommended") setView(requestedView);
  }, []);
```

Replace with:

```ts
  useEffect(() => {
    const requestedView = new URLSearchParams(window.location.search).get("view");
    if (requestedView === "all" || requestedView === "matches" || requestedView === "review" || requestedView === "recommended") setView(requestedView);
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id ?? null));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) { setSavedKeys(new Set()); return; }
    loadSavedAwards(userId).then((rows) => setSavedKeys(new Set(rows.map((row) => savedKey(row.kind, row.id)))));
  }, [userId]);
```

- [ ] **Step 7: Add the `toggleSave` handler**

Find:

```ts
  const answerCatalogue = (awardId: string, questionId: string, value: string) => setCatalogueAnswers((current) => {
    const next = { ...current, [awardId]: { ...current[awardId], [questionId]: value } };
    try {
      const serialized = JSON.stringify(next);
      window.sessionStorage.setItem("qscout-scholarship-catalogue-answers", serialized);
      window.localStorage.setItem("qscout-scholarship-catalogue-answers", serialized);
    } catch {
      // Keep the answer in memory if browser storage is unavailable.
    }
    return next;
  });
```

Replace with:

```ts
  const answerCatalogue = (awardId: string, questionId: string, value: string) => setCatalogueAnswers((current) => {
    const next = { ...current, [awardId]: { ...current[awardId], [questionId]: value } };
    try {
      const serialized = JSON.stringify(next);
      window.sessionStorage.setItem("qscout-scholarship-catalogue-answers", serialized);
      window.localStorage.setItem("qscout-scholarship-catalogue-answers", serialized);
    } catch {
      // Keep the answer in memory if browser storage is unavailable.
    }
    return next;
  });
  const toggleSave = (kind: "static" | "catalogue", id: string) => {
    if (!userId) { setNeedsSignInPrompt(true); return; }
    const key = savedKey(kind, id);
    const wasSaved = savedKeys.has(key);
    setSavedKeys((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(key); else next.add(key);
      return next;
    });
    const action = wasSaved ? unsaveAward(userId, kind, id) : saveAward(userId, kind, id);
    action.catch(() => {
      setSavedKeys((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(key); else next.delete(key);
        return next;
      });
    });
  };
```

- [ ] **Step 8: Wire `saved`/`onToggleSave` at both card call sites, and add the sign-in prompt**

Find:

```tsx
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item) => item.kind === "static" ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} onAnswer={(questionId, value) => answer(item.scholarship.id, questionId, value)} /> : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} onAnswer={(questionId, value) => answerCatalogue(item.award.id, questionId, value)} />)}</div>
```

Replace with:

```tsx
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item) => item.kind === "static" ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} onAnswer={(questionId, value) => answer(item.scholarship.id, questionId, value)} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} /> : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} onAnswer={(questionId, value) => answerCatalogue(item.award.id, questionId, value)} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} />)}</div>
```

Find:

```tsx
      <div className="scholarship-page-card-heading"><div><p className="type">PERSONALIZED ELIGIBILITY CHECK</p><h2 id="matches-title">Your scholarship workspace</h2><p className="scholarship-workspace-intro">{totalMatches} strong {totalMatches === 1 ? "match" : "matches"} so far. Complete each card’s questions to make the result more precise.</p></div><div className="scholarship-page-badge"><Sparkles size={16} />Requirements on QScout</div></div>
```

Replace with:

```tsx
      <div className="scholarship-page-card-heading"><div><p className="type">PERSONALIZED ELIGIBILITY CHECK</p><h2 id="matches-title">Your scholarship workspace</h2><p className="scholarship-workspace-intro">{totalMatches} strong {totalMatches === 1 ? "match" : "matches"} so far. Complete each card’s questions to make the result more precise.</p></div><div className="scholarship-page-badge"><Sparkles size={16} />Requirements on QScout</div></div>
      {needsSignInPrompt && !userId && <p className="scholarship-save-signin-hint">Sign in to save scholarships. <Link href="/">Sign in</Link></p>}
```

(This step deliberately does not add the "Saved" tab itself — that's Task 4. At the end of this task, the bookmark icon toggles and persists, but there's no dedicated view to browse saved awards yet.)

- [ ] **Step 9: Add CSS for the bookmark button and sign-in hint**

Find, in `app/globals.css`, the line defining `.scholarship-match-card-top` (currently reads `.scholarship-match-card-top{align-items:flex-start;display:flex;gap:16px;justify-content:space-between}`). Immediately after that declaration in the same stylesheet region (anywhere in `app/globals.css` is fine since the file isn't organized by strict locality — but keep it near the other `.scholarship-*` rules for readability), add:

```css
.scholarship-match-card-actions{align-items:center;display:flex;flex:0 0 auto;gap:8px}
.scholarship-save-toggle{align-items:center;background:transparent;border:0;border-radius:8px;color:var(--qc-58);cursor:pointer;display:inline-flex;padding:6px}
.scholarship-save-toggle:hover{background:var(--qc-53);color:var(--qc-98)}
.scholarship-save-toggle.saved{color:var(--qc-32)}
.scholarship-save-signin-hint{color:var(--qc-118);font-size:12px;margin:0 0 14px}
.scholarship-save-signin-hint a{color:var(--qc-32);font-weight:700}
```

These reuse existing CSS custom properties already defined elsewhere in `app/globals.css` (`--qc-58` is already used for `.scholarship-save-note`'s text color, `--qc-53`/`--qc-98` are already used for the tab hover/active colors, `--qc-32` is already used as the accent/selected color e.g. on `.settings-chips button.selected`, `--qc-118` is already used for `.scholarship-page-hero .eyebrow` and the page disclaimer text) — no new custom properties are introduced.

- [ ] **Step 10: Type-check and build**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 11: Manually verify in the browser**

With `npm run dev` running (kill any stray prior dev server first — `pkill -f "next dev"` — then start fresh so it isn't serving a stale `.next` build):

1. Open `/scholarships` signed out. Confirm the page loads and browses normally.
2. Click a bookmark icon on any card. Confirm the sign-in hint ("Sign in to save scholarships. Sign in") appears near the top of the workspace card, and the bookmark icon does **not** visually toggle to "saved."
3. Sign in (via `/`, using a real or test account). Return to `/scholarships`.
4. Click the bookmark icon on one static scholarship card and one catalogue award card. Confirm each icon fills in (`saved` style) immediately.
5. Reload the page. Confirm both bookmark icons are still shown as saved — this proves the Supabase round-trip, not just local React state (requires Task 1 Step 2's migration to have been applied; if it wasn't, this step will fail with the icons reverting after reload — apply the migration and retry before proceeding).
6. Click one of the saved icons again to unsave it. Reload. Confirm it stays unsaved.

- [ ] **Step 12: Commit**

```bash
git add app/scholarships/page.tsx app/globals.css
git commit -m "$(cat <<'EOF'
Add bookmark toggle for saving scholarships

Every card gets a bookmark icon that saves/unsaves an award to the
signed-in student's account. Signed-out visitors see a sign-in prompt
instead of a silent failure. No dedicated saved-awards view yet.
EOF
)"
```

---

### Task 4: Saved tab, deadline display, and unresolved-award handling

**Files:**
- Modify: `app/scholarships/page.tsx`

**Interfaces:**
- Consumes: `extractDeadline`, `deadlineSortKey` from `../lib/deadline` (Task 2); `userId`, `savedKeys`, `savedKey`, `toggleSave` from Task 3.

- [ ] **Step 1: Import the deadline helpers**

Find:

```ts
import { loadSavedAwards, saveAward, unsaveAward } from "../lib/saved-scholarships";
```

Replace with:

```ts
import { loadSavedAwards, saveAward, unsaveAward } from "../lib/saved-scholarships";
import { deadlineSortKey, extractDeadline } from "../lib/deadline";
```

- [ ] **Step 2: Widen the `view` type and add a `deadlineText` prop to both card components**

Find:

```ts
  const [view, setView] = useState<"recommended" | "all" | "matches" | "review">("recommended");
```

Replace with:

```ts
  const [view, setView] = useState<"recommended" | "all" | "matches" | "review" | "saved">("recommended");
```

Find:

```tsx
function ScholarshipCard({ scholarship, answers, onAnswer, saved, onToggleSave }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];
```

Replace with:

```tsx
function ScholarshipCard({ scholarship, answers, onAnswer, saved, onToggleSave, deadlineText }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];
```

Find:

```tsx
    <div className="scholarship-match-meta"><span><b>Value:</b> {scholarship.value}</span><span><b>Application:</b> {scholarship.application}</span></div>
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={officialScholarshipsUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
```

Replace with:

```tsx
    <div className="scholarship-match-meta"><span><b>Value:</b> {scholarship.value}</span><span><b>Application:</b> {scholarship.application}</span></div>
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award's description: {deadlineText}</p>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={officialScholarshipsUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
```

Find:

```tsx
function CatalogueCard({ award, context, answers, onAnswer, saved, onToggleSave }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void }) {
```

Replace with:

```tsx
function CatalogueCard({ award, context, answers, onAnswer, saved, onToggleSave, deadlineText }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null }) {
```

Find:

```tsx
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={award.sourceUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
```

Replace with:

```tsx
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award's description: {deadlineText}</p>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={award.sourceUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
```

- [ ] **Step 3: Add the "Saved" tab button**

Find:

```tsx
      <div className="scholarship-tabs"><button className={view === "recommended" ? "active" : ""} type="button" onClick={() => setView("recommended")}>Recommended for you <span>{recommendedCount}</span></button><button className={view === "all" ? "active" : ""} type="button" onClick={() => setView("all")}>All routes <span>{totalRoutes}</span></button><button className={view === "matches" ? "active" : ""} type="button" onClick={() => setView("matches")}>Strong matches <span>{totalMatches}</span></button><button className={view === "review" ? "active" : ""} type="button" onClick={() => setView("review")}>Needs review <span>{totalReviews}</span></button></div>
```

Replace with:

```tsx
      <div className="scholarship-tabs"><button className={view === "recommended" ? "active" : ""} type="button" onClick={() => setView("recommended")}>Recommended for you <span>{recommendedCount}</span></button><button className={view === "all" ? "active" : ""} type="button" onClick={() => setView("all")}>All routes <span>{totalRoutes}</span></button><button className={view === "matches" ? "active" : ""} type="button" onClick={() => setView("matches")}>Strong matches <span>{totalMatches}</span></button><button className={view === "review" ? "active" : ""} type="button" onClick={() => setView("review")}>Needs review <span>{totalReviews}</span></button><button className={view === "saved" ? "active" : ""} type="button" onClick={() => setView("saved")}>Saved <span>{savedKeys.size}</span></button></div>
```

- [ ] **Step 4: Make the visible-item filters and sort respect the "saved" view**

Find:

```tsx
  const visibleScholarships = scholarships.filter((scholarship) => {
    const matchesSearch = normalizedSearch.length === 0 || `${scholarship.title} ${scholarship.label} ${scholarship.summary} ${scholarship.requirements.join(" ")}`.toLowerCase().includes(normalizedSearch);
    const status = evaluations[scholarship.id].status;
    const matchesView = normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? status !== "not-eligible" : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView;
  });
  const visibleCatalogue = catalogue.filter((award) => {
    const matchesSearch = normalizedSearch.length === 0 || `${award.title} ${award.section} ${award.details}`.toLowerCase().includes(normalizedSearch);
    const status = catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status;
    const matchesView = normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? recommendedAward(award, context) : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView;
  });
```

Replace with:

```tsx
  const visibleScholarships = scholarships.filter((scholarship) => {
    const matchesSearch = normalizedSearch.length === 0 || `${scholarship.title} ${scholarship.label} ${scholarship.summary} ${scholarship.requirements.join(" ")}`.toLowerCase().includes(normalizedSearch);
    const status = evaluations[scholarship.id].status;
    const matchesView = view === "saved" ? savedKeys.has(savedKey("static", scholarship.id)) : normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? status !== "not-eligible" : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView;
  });
  const visibleCatalogue = catalogue.filter((award) => {
    const matchesSearch = normalizedSearch.length === 0 || `${award.title} ${award.section} ${award.details}`.toLowerCase().includes(normalizedSearch);
    const status = catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status;
    const matchesView = view === "saved" ? savedKeys.has(savedKey("catalogue", award.id)) : normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? recommendedAward(award, context) : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView;
  });
```

(Note: for the "saved" view, search still narrows the results — `matchesSearch` is still applied — but no longer bypasses the saved-only requirement the way it bypasses other tabs' filters. This is intentional: the Saved tab should never show an unsaved award just because it matches a search term.)

- [ ] **Step 5: Sort by deadline when viewing Saved**

Find:

```tsx
  const orderedCards: ScholarshipListItem[] = [
    ...visibleScholarships.map((scholarship) => ({ kind: "static" as const, scholarship })),
    ...visibleCatalogue.map((award) => ({ kind: "catalogue" as const, award })),
  ].sort((left, right) => {
    const leftStatus = left.kind === "static" ? evaluations[left.scholarship.id].status : catalogueEvaluation(left.award, context, catalogueAnswers[left.award.id] ?? {}).status;
    const rightStatus = right.kind === "static" ? evaluations[right.scholarship.id].status : catalogueEvaluation(right.award, context, catalogueAnswers[right.award.id] ?? {}).status;
    const priority = (status: EvaluationStatus) => status === "match" ? 0 : status === "review" ? 1 : 2;
    return priority(leftStatus) - priority(rightStatus);
  });
```

Replace with:

```tsx
  const itemDeadlineText = (item: ScholarshipListItem) => extractDeadline(item.kind === "static" ? `${item.scholarship.application} ${item.scholarship.requirements.join(" ")}` : item.award.details);
  const orderedCards: ScholarshipListItem[] = [
    ...visibleScholarships.map((scholarship) => ({ kind: "static" as const, scholarship })),
    ...visibleCatalogue.map((award) => ({ kind: "catalogue" as const, award })),
  ].sort((left, right) => {
    if (view === "saved") return deadlineSortKey(itemDeadlineText(left)) - deadlineSortKey(itemDeadlineText(right));
    const leftStatus = left.kind === "static" ? evaluations[left.scholarship.id].status : catalogueEvaluation(left.award, context, catalogueAnswers[left.award.id] ?? {}).status;
    const rightStatus = right.kind === "static" ? evaluations[right.scholarship.id].status : catalogueEvaluation(right.award, context, catalogueAnswers[right.award.id] ?? {}).status;
    const priority = (status: EvaluationStatus) => status === "match" ? 0 : status === "review" ? 1 : 2;
    return priority(leftStatus) - priority(rightStatus);
  });
```

- [ ] **Step 6: Pass `deadlineText` at the card render call site, and change it from a single expression to a block body**

Find:

```tsx
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item) => item.kind === "static" ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} onAnswer={(questionId, value) => answer(item.scholarship.id, questionId, value)} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} /> : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} onAnswer={(questionId, value) => answerCatalogue(item.award.id, questionId, value)} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} />)}</div>
```

Replace with:

```tsx
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item) => {
        const deadlineText = view === "saved" ? itemDeadlineText(item) : undefined;
        return item.kind === "static"
          ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} onAnswer={(questionId, value) => answer(item.scholarship.id, questionId, value)} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} />
          : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} onAnswer={(questionId, value) => answerCatalogue(item.award.id, questionId, value)} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} />;
      })}</div>
```

- [ ] **Step 7: Add unresolved-saved-award placeholders and a Saved-specific empty state**

Find:

```tsx
      {orderedCards.length > 0 && pageCount > 1 && <nav className="scholarship-pagination" aria-label="Scholarship pages"><button type="button" disabled={activePage === 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage === pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button></nav>}
      {orderedCards.length === 0 && <div className="scholarship-page-empty"><CircleHelp size={20} /><h3>No routes in this view</h3><p>Complete more scholarship-specific questions or adjust your search.</p></div>}
```

Replace with:

```tsx
      {orderedCards.length > 0 && pageCount > 1 && <nav className="scholarship-pagination" aria-label="Scholarship pages"><button type="button" disabled={activePage === 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage === pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button></nav>}
      {orderedCards.length === 0 && <div className="scholarship-page-empty"><CircleHelp size={20} /><h3>{view === "saved" ? "No saved scholarships yet" : "No routes in this view"}</h3><p>{view === "saved" ? "Tap the bookmark icon on any scholarship to save it here." : "Complete more scholarship-specific questions or adjust your search."}</p></div>}
      {view === "saved" && [...savedKeys].filter((key) => {
        const [kind, id] = key.split(":");
        return kind === "static" ? !scholarships.some((scholarship) => scholarship.id === id) : !catalogue.some((award) => award.id === id);
      }).map((key) => {
        const [kind, id] = key.split(":") as ["static" | "catalogue", string];
        return <div key={key} className="scholarship-save-unresolved"><p>This award is no longer listed in the live catalogue.</p><button type="button" onClick={() => toggleSave(kind, id)}>Remove from saved</button></div>;
      })}
```

- [ ] **Step 8: Add CSS for the deadline line and unresolved placeholder**

Add to `app/globals.css`, near the rules added in Task 3 Step 9:

```css
.scholarship-save-deadline{color:var(--qc-118);font-size:12px;margin:8px 0 0}
.scholarship-save-unresolved{align-items:center;background:var(--qc-86);border:1px solid var(--qc-126);border-radius:13px;display:flex;justify-content:space-between;margin-top:10px;padding:14px 17px}
.scholarship-save-unresolved p{color:var(--qc-89);font-size:12px;margin:0}
.scholarship-save-unresolved button{background:transparent;border:1px solid var(--qc-92);border-radius:8px;color:var(--qc-90);cursor:pointer;font:700 11px 'DM Sans';padding:8px 11px}
```

These reuse existing custom properties (`--qc-118` for muted text, `--qc-86`/`--qc-126` are already used together for `.scholarship-match-card`'s background/border, `--qc-89`/`--qc-92`/`--qc-90` are already used together for `.scholarship-pagination button`'s muted-button styling) — no new custom properties.

- [ ] **Step 9: Type-check and build**

Run: `npx tsc --noEmit`
Expected: no errors.

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 10: Manually verify in the browser**

With a fresh `npm run dev` (kill any stray prior server first) and signed in with at least one saved static scholarship and one saved catalogue award from Task 3's verification:

1. Click the "Saved" tab. Confirm it shows exactly the awards you saved, and the tab's count badge matches.
2. Confirm each saved card shows a "Deadline mentioned in this award's description: ..." line **only if** that award's own text contains recognizable deadline phrasing — cross-check against the award's expanded "Show all requirements" text to confirm the extracted phrase actually appears verbatim in the source text.
3. Switch to any other tab (Recommended, All routes, etc.) and confirm the deadline line does **not** appear on any card there, including the ones you saved.
4. If you saved two awards with different deadline months, confirm they're ordered soonest-first in the Saved tab.
5. Unsave everything. Confirm the Saved tab shows the "No saved scholarships yet" empty state, not the generic one.
6. (Optional, requires directly deleting a row via the Supabase dashboard table editor to simulate an award disappearing from the live catalogue) Save an award, then manually edit its `award_id` in the `saved_scholarships` table to a value that doesn't exist in the catalogue. Reload the Saved tab and confirm the "no longer listed" placeholder appears with a working "Remove from saved" button, instead of a crash.

- [ ] **Step 11: Commit**

```bash
git add app/scholarships/page.tsx app/globals.css
git commit -m "$(cat <<'EOF'
Add Saved tab with deadline sorting and unresolved-award handling

The Saved tab filters to saved awards only, sorts them by best-effort
deadline (soonest first), and shows a "no longer listed" placeholder
for a saved catalogue award that's since dropped out of the live
catalogue rather than crashing or silently disappearing.
EOF
)"
```

---

## Self-Review Notes

- **Spec coverage:** Data model + client module → Task 1. Deadline extraction (never-guess requirement) → Task 2. Bookmark toggle, persistence, guest sign-in prompt → Task 3. Saved tab, deadline display scoped only to that tab, sort order, unresolved-award placeholder, empty state → Task 4. Testing/verification → each task's manual-check steps, matching the spec's checklist one-for-one (build/tsc, guest browsing, save/reload persistence, unsave, deadline scoping, unresolved placeholder).
- **Placeholder scan:** no TBDs; every step has literal code, literal shell commands, or a literal `node -e` check.
- **Type consistency:** `SavedAwardRef` (Task 1) fields (`kind`, `id`) match the `savedKey(kind, id)` helper (Task 3) and the `deadlineText?: string | null` prop (Task 4) added identically to both `ScholarshipCard` and `CatalogueCard`. `extractDeadline`/`deadlineSortKey` (Task 2) signatures match exactly how Task 4 calls them.
