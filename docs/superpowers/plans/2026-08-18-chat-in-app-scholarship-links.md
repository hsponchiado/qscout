# Chat In-App Scholarship Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When QScout's chat assistant cites a scholarship, the link takes the student to that specific award's card on `/scholarships` — same tab, auto-scrolled into view, briefly glowing — instead of away to the external Queen's site.

**Architecture:** The chat's system prompt (`app/lib/chat.ts`) gains a QScout deep-link per award, built server-side in `app/api/chat/route.ts` using the existing `getSiteUrl()` helper. `/scholarships` reads a `?highlight=<id>&highlightKind=<static|catalogue>` query parameter the same way it already reads `?view=`, force-switches to the "All routes" tab (guaranteed to contain every award), jumps to the right page, and applies a CSS-only glow.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript. No new dependencies.

## Global Constraints

- No new routes or pages. The destination is the existing `/scholarships` catalogue grid.
- `/eligibility` and `eligibilityHref` are untouched — this is a second, separate query-param scheme (`highlight`/`highlightKind`) for the catalogue grid, not a change to the existing "Open eligibility check" deep-linking.
- Chat links navigate in the same tab (a plain `<a href>`, no `target="_blank"`, no client-side router — a full page load is fine).
- No error/toast state for a stale or not-found award id — landing on "All routes" with nothing scrolled/highlighted is the accepted fallback.
- The `highlight`/`highlightKind` params are never stripped from the URL after use — revisiting the link (back/forward, bookmark, re-share) is expected to replay the reveal every time.
- The chat's system prompt keeps the award's real Queen's URL alongside the new QScout URL (for the model's own grounding) — only the citation instruction changes to use the QScout URL.
- Match this repo's existing conventions: extend `scripts/check-chat-prompt.mts` (don't create a new check script) for the one piece of this feature that's a pure function; everything UI-side has no automated test, matching every other UI-only change in this project.
- Verification before each task's commit: `npm run build` and `npm run lint` must both pass clean.

Spec: `docs/superpowers/specs/2026-08-18-chat-in-app-scholarship-links-design.md`

**A cross-effect subtlety task 2's implementer must know about:** `app/scholarships/page.tsx` already has two effects that fire on `view`/`page` changes — one resets `page` to `1` whenever `view` changes, the other scrolls the window to the top whenever `view`/`page` changes. Forcing `view` to `"all"` (to reveal a highlighted award) triggers both of these as an intermediate step before this feature's own effects compute the real target page and scroll to the card. This is harmless (the intermediate `page = 1` / scroll-to-top state is corrected within the same async catalogue-load window, before the student would notice) **only if the two new effects in Task 2 are declared textually after both existing effects** in the component — React runs effects in declaration order within a commit, so declaring them later ensures this feature's `scrollIntoView` call is the last word on scroll position, not `window.scrollTo(top)`. Task 2's steps place the new effects at the correct location for exactly this reason — don't move them earlier in the file.

---

### Task 1: Chat cites the QScout URL instead of the external one

**Files:**
- Modify: `app/lib/chat.ts`
- Modify: `app/api/chat/route.ts`
- Modify: `app/components/ChatAssistant.tsx`
- Modify: `scripts/check-chat-prompt.mts`

**Interfaces:**
- Consumes: nothing new — uses the existing `getSiteUrl()` (`app/lib/site-url.ts`), `CatalogueAward` type, and `buildSystemPrompt`/`buildSafeProfileSubset` already in this file.
- Produces: `export type CatalogueAwardWithQScoutUrl = CatalogueAward & { qscoutUrl: string }` from `app/lib/chat.ts`; `buildSystemPrompt`'s parameter type changes from `CatalogueAward[]` to `CatalogueAwardWithQScoutUrl[]`. Nothing else in the codebase currently imports `buildSystemPrompt` besides `app/api/chat/route.ts`, so this is a contained, non-breaking widening.

- [ ] **Step 1: Widen `buildSystemPrompt`'s type and citation instruction in `app/lib/chat.ts`**

Add the new exported type right after the existing `SafeProfile` type:

```ts
export type CatalogueAwardWithQScoutUrl = CatalogueAward & { qscoutUrl: string };
```

Change `buildSystemPrompt`'s signature and catalogue-block formatting:

```ts
export function buildSystemPrompt(catalogue: CatalogueAwardWithQScoutUrl[], profile: SafeProfile): string {
  const catalogueBlock = catalogue
    .map((award) => `- ${award.title} (${award.section})\n  QScout page: ${award.qscoutUrl}\n  Official source: ${award.sourceUrl}\n  Details: ${award.details}`)
    .join("\n\n");
```

(Only the `.map(...)` line inside `buildSystemPrompt` changes — everything else in the function, including the `profileLines`/`profileSection` construction, stays exactly as-is.)

Change the citation instruction line — replace:

```
When you discuss a specific award, cite it as a markdown link in the form [Award Title](sourceUrl). Do not use any other markdown formatting — no bold, no headings, no bullet lists, no asterisks or hash symbols. Write in plain prose paragraphs, with links in that one exact format only.
```

with:

```
When you discuss a specific award, cite it as a markdown link in the form [Award Title](QScout page URL) — always use that award's QScout page URL for the link, never the Official source URL. Do not use any other markdown formatting — no bold, no headings, no bullet lists, no asterisks or hash symbols. Write in plain prose paragraphs, with links in that one exact format only.
```

- [ ] **Step 2: Attach `qscoutUrl` to every award before merging, in `app/api/chat/route.ts`**

Change the import line from:

```ts
import { buildSystemPrompt, type SafeProfile } from "../../lib/chat";
```

to:

```ts
import { buildSystemPrompt, type CatalogueAwardWithQScoutUrl, type SafeProfile } from "../../lib/chat";
```

Change the catalogue-fetching block. Replace:

```ts
  const siteUrl = getSiteUrl();
  let catalogue: CatalogueAward[];
  try {
    const catalogueResponse = await fetch(`${siteUrl}/api/scholarships`);
    if (!catalogueResponse.ok) {
      console.error(`[chat] Failed to fetch /api/scholarships: ${catalogueResponse.status}`);
      return NextResponse.json({ error: "Could not load the scholarship catalogue." }, { status: 502 });
    }
    const catalogueData = await catalogueResponse.json();
    catalogue = [...catalogueData.scholarships, ...staticCatalogueAwards];
  } catch (fetchError) {
    console.error("[chat] Failed to fetch/parse /api/scholarships:", fetchError);
    return NextResponse.json({ error: "Could not load the scholarship catalogue." }, { status: 502 });
  }
```

with:

```ts
  const siteUrl = getSiteUrl();
  let catalogue: CatalogueAwardWithQScoutUrl[];
  try {
    const catalogueResponse = await fetch(`${siteUrl}/api/scholarships`);
    if (!catalogueResponse.ok) {
      console.error(`[chat] Failed to fetch /api/scholarships: ${catalogueResponse.status}`);
      return NextResponse.json({ error: "Could not load the scholarship catalogue." }, { status: 502 });
    }
    const catalogueData = await catalogueResponse.json();
    const catalogueWithUrls: CatalogueAwardWithQScoutUrl[] = catalogueData.scholarships.map((award: CatalogueAward) => ({
      ...award,
      qscoutUrl: `${siteUrl}/scholarships?highlight=${encodeURIComponent(award.id)}&highlightKind=catalogue`,
    }));
    const staticWithUrls: CatalogueAwardWithQScoutUrl[] = staticCatalogueAwards.map((award) => ({
      ...award,
      qscoutUrl: `${siteUrl}/scholarships?highlight=${encodeURIComponent(award.id)}&highlightKind=static`,
    }));
    catalogue = [...catalogueWithUrls, ...staticWithUrls];
  } catch (fetchError) {
    console.error("[chat] Failed to fetch/parse /api/scholarships:", fetchError);
    return NextResponse.json({ error: "Could not load the scholarship catalogue." }, { status: 502 });
  }
```

`staticCatalogueAwards` itself (the module-level array built from `staticScholarships`) is unchanged — only the merge step now attaches `qscoutUrl` to each entry from both sources.

- [ ] **Step 3: Same-tab link in `app/components/ChatAssistant.tsx`**

Change:

```tsx
    typeof part === "string" ? <span key={index}>{part}</span> : <a key={index} href={part.href} target="_blank" rel="noreferrer">{part.label}</a>
```

to:

```tsx
    typeof part === "string" ? <span key={index}>{part}</span> : <a key={index} href={part.href}>{part.label}</a>
```

- [ ] **Step 4: Extend `scripts/check-chat-prompt.mts`**

Change the import line from:

```ts
import { buildSafeProfileSubset, buildSystemPrompt, type SafeProfile } from "../app/lib/chat.ts";
import type { StudentProfile } from "../app/lib/profile.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";
```

to:

```ts
import { buildSafeProfileSubset, buildSystemPrompt, type CatalogueAwardWithQScoutUrl, type SafeProfile } from "../app/lib/chat.ts";
import type { StudentProfile } from "../app/lib/profile.ts";
```

(`CatalogueAward` is no longer referenced directly once the fixture below uses the widened type — removing the now-unused import keeps lint clean.)

Change the `award` fixture from:

```ts
const award: CatalogueAward = {
  id: "test-award",
  section: "Open to All Students",
  title: "Test Scholarship",
  details: "Awarded to students with strong academic standing.",
  sourceUrl: "https://example.com/test-scholarship",
  sourceLabel: "Test source",
  applicationRequired: true,
};
```

to:

```ts
const award: CatalogueAwardWithQScoutUrl = {
  id: "test-award",
  section: "Open to All Students",
  title: "Test Scholarship",
  details: "Awarded to students with strong academic standing.",
  sourceUrl: "https://example.com/test-scholarship",
  sourceLabel: "Test source",
  applicationRequired: true,
  qscoutUrl: "https://qscout.example.com/scholarships?highlight=test-award&highlightKind=catalogue",
};
```

Add three new `check(...)` calls directly after the existing `check("buildSystemPrompt includes the award source URL", ...)` line:

```ts
check("buildSystemPrompt includes the award's QScout page URL", prompt.includes("https://qscout.example.com/scholarships?highlight=test-award&highlightKind=catalogue"));
check("buildSystemPrompt still includes the official source URL for grounding", prompt.includes("https://example.com/test-scholarship"));
check("buildSystemPrompt's citation instruction references the QScout page, not the official source", prompt.includes("QScout page URL") && prompt.includes("never the Official source URL"));
```

Leave every other line in the file (the `leakedProfile` block and its checks) exactly as-is.

- [ ] **Step 5: Run the check script**

```bash
npx tsx scripts/check-chat-prompt.mts
```

Expected: every `check(...)` line prints `PASS:`, including the 3 new ones, ending in `All checks passed.` with exit code 0.

- [ ] **Step 6: Build and lint**

```bash
npm run build
npm run lint
```

Expected: both pass clean.

- [ ] **Step 7: Commit**

```bash
git add app/lib/chat.ts app/api/chat/route.ts app/components/ChatAssistant.tsx scripts/check-chat-prompt.mts
git commit -m "Cite the QScout page instead of the external source in chat replies"
```

---

### Task 2: `/scholarships` reveals and glows the linked card

**Files:**
- Modify: `app/scholarships/page.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Consumes: nothing from Task 1 directly (this task only needs to correctly interpret the `highlight`/`highlightKind` query params — it doesn't import anything from `app/lib/chat.ts`).
- Produces: no new exports — this is the leaf UI consumer, and the final piece of this feature.

- [ ] **Step 1: Add two new state variables**

In `ScholarshipMatchesPage`, directly after the existing `const [actionHint, setActionHint] = useState<{ key: string; type: "signin" | "error" } | null>(null);` line, add:

```ts
  const [highlightTarget, setHighlightTarget] = useState<{ id: string; kind: "static" | "catalogue" } | null>(null);
  const [glowingId, setGlowingId] = useState<string | null>(null);
```

- [ ] **Step 2: Read the highlight params in the existing `?view=` effect**

Replace:

```ts
  useEffect(() => {
    const requestedView = new URLSearchParams(window.location.search).get("view");
    if (requestedView === "all" || requestedView === "matches" || requestedView === "review" || requestedView === "recommended" || requestedView === "saved") setView(requestedView);
  }, []);
```

with:

```ts
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const highlightId = params.get("highlight");
    const highlightKind = params.get("highlightKind");
    if (highlightId && (highlightKind === "static" || highlightKind === "catalogue")) {
      setHighlightTarget({ id: highlightId, kind: highlightKind });
      setView("all");
      return;
    }
    const requestedView = params.get("view");
    if (requestedView === "all" || requestedView === "matches" || requestedView === "review" || requestedView === "recommended" || requestedView === "saved") setView(requestedView);
  }, []);
```

- [ ] **Step 3: Add the two reveal effects, in the correct location**

Find the two existing effects immediately following the `paginatedCards` computation:

```ts
  useEffect(() => {
    setPage(1);
  }, [view, search, catalogue.length]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [view, page]);
```

Add the two new effects **directly after these two** (before the `const answer = ...` line that follows) — this ordering matters, see the Global Constraints note on why:

```ts
  useEffect(() => {
    if (!highlightTarget) return;
    const index = orderedCards.findIndex((item) =>
      item.kind === highlightTarget.kind &&
      (item.kind === "static" ? item.scholarship.id : item.award.id) === highlightTarget.id
    );
    if (index === -1) return;
    setPage(Math.floor(index / pageSize) + 1);
  }, [highlightTarget, orderedCards]);

  useEffect(() => {
    if (!highlightTarget) return;
    const cardId = `card-${highlightTarget.kind}-${highlightTarget.id}`;
    const node = document.getElementById(cardId);
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setGlowingId(cardId);
    setHighlightTarget(null);
    const timeout = setTimeout(() => setGlowingId(null), 4000);
    return () => clearTimeout(timeout);
  }, [highlightTarget, activePage, paginatedCards]);
```

- [ ] **Step 4: Give each card a stable id and an `isGlowing` prop**

In `ScholarshipCard`'s props destructuring and type, change:

```ts
function ScholarshipCard({ scholarship, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error" }) {
```

to:

```ts
function ScholarshipCard({ scholarship, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint, isGlowing }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean }) {
```

And its returned `<article>` opening tag, from:

```tsx
  return <article className={`scholarship-match-card ${evaluation.status}`}>
```

to:

```tsx
  return <article id={`card-static-${scholarship.id}`} className={`scholarship-match-card ${evaluation.status}${isGlowing ? " highlight-glow" : ""}`}>
```

In `CatalogueCard`'s props destructuring and type, change:

```ts
function CatalogueCard({ award, context, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error" }) {
```

to:

```ts
function CatalogueCard({ award, context, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint, isGlowing }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean }) {
```

And its returned `<article>` opening tag, from:

```tsx
  return <article className={`scholarship-match-card catalogue-award ${evaluation.status}`}>
```

to:

```tsx
  return <article id={`card-catalogue-${award.id}`} className={`scholarship-match-card catalogue-award ${evaluation.status}${isGlowing ? " highlight-glow" : ""}`}>
```

- [ ] **Step 5: Pass `isGlowing` at the call sites**

Find (one statement, currently spanning two lines):

```tsx
        return item.kind === "static"
          ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} onAnswer={(questionId, value) => answer(item.scholarship.id, questionId, value)} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} />
          : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} onAnswer={(questionId, value) => answerCatalogue(item.award.id, questionId, value)} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} />;
```

Replace with (adds one `isGlowing={...}` prop to each):

```tsx
        return item.kind === "static"
          ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} onAnswer={(questionId, value) => answer(item.scholarship.id, questionId, value)} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-static-${item.scholarship.id}`} />
          : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} onAnswer={(questionId, value) => answerCatalogue(item.award.id, questionId, value)} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-catalogue-${item.award.id}`} />;
```

- [ ] **Step 6: Add the glow CSS**

Append to `app/globals.css`:

```css
@keyframes qscout-highlight-glow{0%{outline-color:rgba(255,255,255,.95)}100%{outline-color:rgba(255,255,255,0)}}
.scholarship-match-card.highlight-glow{outline:3px solid rgba(255,255,255,.95);outline-offset:3px;animation:qscout-highlight-glow 4s ease-out forwards}
```

- [ ] **Step 7: Build and lint**

```bash
npm run build
npm run lint
```

Expected: both pass clean.

- [ ] **Step 8: Manual verification**

```bash
npm run dev
```

Open `http://localhost:3000/scholarships?highlight=<a-real-catalogue-award-id>&highlightKind=catalogue` directly (grab a real id from the network tab's `/api/scholarships` response, or from a chat-generated link once Task 1 is live). Confirm:
- The page force-switches to "All routes" regardless of any other tab it might otherwise default to.
- It lands on the page containing that award (not necessarily page 1).
- The card smoothly scrolls into view.
- A white outline glow appears around that card and fades out over about 4 seconds.
- Repeat with a static scholarship id and `highlightKind=static` (e.g. `general-bursary`) to confirm that path works too.
- Try a nonexistent id (`?highlight=does-not-exist&highlightKind=catalogue`) and confirm the page loads normally on "All routes" with no error and no stuck loading state.

- [ ] **Step 9: Commit**

```bash
git add app/scholarships/page.tsx app/globals.css
git commit -m "Reveal and glow the linked card when /scholarships is opened with a highlight param"
```

---

### Task 3: End-to-end verification and documentation

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: the fully-wired feature from Tasks 1-2.
- Produces: nothing new — verification and documentation only.

- [ ] **Step 1: Add manual verification steps to `CLAUDE.md`'s existing checklist**

Read `CLAUDE.md`'s "Verification before handing off a change" section first to find the actual next unused number in that numbered list (do not assume — a prior plan earlier this session added item 14, and another added item 15; this one is likely 16, but confirm against the real file). Insert it after the last existing item, before "Do not claim a feature works solely because TypeScript compiles.":

```markdown
N. For chat-link changes: ask the chat assistant about a specific award, click the resulting link, and confirm it navigates in the same tab to `/scholarships`, switches to "All routes," and the correct card scrolls into view with a fading glow — for both a catalogue-sourced award and one of the 7 static scholarships.
```

- [ ] **Step 2: Full end-to-end check**

1. Sign in, open the chat assistant, and ask a question that names a specific catalogue-sourced award by title (e.g. "Can I apply for the Dance Club Award if I'm not a member?"). Confirm the reply cites it as a link.
2. Click the link. Confirm: same-tab navigation, lands on `/scholarships` with "All routes" active, the correct card is scrolled into view, and it glows then fades.
3. Ask a question that names one of the 7 static scholarships (e.g. "What is the Queen's General Bursary?"). Confirm its link also resolves correctly with `highlightKind=static`.
4. Confirm the award's real Queen's page is still reachable from the card QScout lands you on (the existing official-link/eligibility-check UI on that card, unchanged by this feature).
5. Run `npm run build && npm run lint` one final time from a clean state to confirm the whole feature builds together with Tasks 1 and 2.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "Document chat-link verification steps in CLAUDE.md"
```
