# Chat in-app scholarship links design

## Problem

QScout's chat assistant cites specific awards as markdown links pointing at each award's real Queen's University page (`app/lib/chat.ts`'s `buildSystemPrompt` tells the model to cite `[Award Title](sourceUrl)`, and every award's `sourceUrl` is the external Queen's site). Clicking a link in the chat panel takes the student away from QScout entirely, into a new tab, to a generic university page — never to the specific scholarship's own workspace inside QScout, where the student can see its full requirements, run the eligibility check, and save it.

QScout already has everything needed to fix this: `/scholarships?kind=<static|catalogue>&id=<award-id>`-style deep linking already exists in one form (`eligibilityHref` in `app/scholarships/page.tsx`, used by the "Open eligibility check" links on cards), and the catalogue grid on `/scholarships` already reads a query parameter on mount (`?view=`) the same way this feature needs to.

## Scope

**In scope:**
- The chat's system prompt cites each award using a QScout URL instead of the external Queen's URL, for both catalogue-sourced awards and the 7 static scholarships.
- Chat links navigate in the same browser tab (previously `target="_blank"`).
- `/scholarships` reads a `?highlight=<id>&highlightKind=<static|catalogue>` query parameter, force-switches to the "All routes" tab (which always contains every award regardless of match status), jumps to the page containing that award, scrolls it into view, and applies a white glowing outline that fades out automatically after a few seconds.

**Out of scope:**
- Any new page or route. The destination is the existing `/scholarships` catalogue grid — no scholarship-detail page is created.
- Any change to `/eligibility`, `eligibilityHref`, or the "Open eligibility check" flow. That existing deep-linking pattern is untouched; this feature adds a second, separate query-param scheme (`highlight`/`highlightKind`) for the catalogue grid itself.
- An error/toast state for a stale or not-found award id. The fallback (land on "All routes" with nothing scrolled/highlighted) is silent and non-broken; revisit only if this proves confusing in practice.
- Stripping the `highlight`/`highlightKind` params from the URL after the reveal. Revisiting the same link (back/forward, bookmark, re-share) replays the reveal every time, which is treated as consistent/reproducible behavior, not a bug.
- A client-side soft navigation (Next `<Link>`/router) for the chat's links. A plain same-tab `<a href>` (full page load) is simpler and sufficient; nothing about this feature requires avoiding a page reload.
- Any change to the 7 static scholarships' own content, eligibility logic, or matching.

## Design

### Chat system prompt — citing the QScout URL

`app/api/chat/route.ts` already computes `siteUrl` via the existing `getSiteUrl()` helper (the same helper it already uses for its own internal `/api/scholarships` self-fetch) and already builds two separate award arrays before merging them — `catalogueData.scholarships` (from the live catalogue) and `staticCatalogueAwards` (the 7 hand-authored scholarships, built at module scope). Right where they're currently merged (`catalogue = [...catalogueData.scholarships, ...staticCatalogueAwards];`), attach a QScout deep-link to each, tagged with the correct `highlightKind` per source:

```ts
const catalogueWithUrls = catalogueData.scholarships.map((award: CatalogueAward) => ({
  ...award,
  qscoutUrl: `${siteUrl}/scholarships?highlight=${encodeURIComponent(award.id)}&highlightKind=catalogue`,
}));
const staticWithUrls = staticCatalogueAwards.map((award) => ({
  ...award,
  qscoutUrl: `${siteUrl}/scholarships?highlight=${encodeURIComponent(award.id)}&highlightKind=static`,
}));
catalogue = [...catalogueWithUrls, ...staticWithUrls];
```

`app/lib/chat.ts`'s `buildSystemPrompt` widens its parameter type to `(CatalogueAward & { qscoutUrl: string })[]` and prints both URLs per award in the catalogue block — the real Queen's page stays for the model's own grounding (and remains one click away from the QScout page itself), but the citation instruction points at the QScout URL specifically:

```
- ${award.title} (${award.section})
  QScout page: ${award.qscoutUrl}
  Official source: ${award.sourceUrl}
  Details: ${award.details}
```

The instruction line changes from *"cite it as a markdown link in the form `[Award Title](sourceUrl)`"* to *"cite it as a markdown link using that award's **QScout page** URL, never the Official source URL."*

### Chat link rendering — same tab

`app/components/ChatAssistant.tsx`'s `renderMessageText` currently renders every parsed markdown link as `<a href={part.href} target="_blank" rel="noreferrer">`. Since every link the chat emits going forward is an internal QScout URL, this simplifies to a plain same-tab link:

```tsx
<a key={index} href={part.href}>{part.label}</a>
```

The existing link-parsing regex (`/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g`) requires an absolute `http(s)://` URL and needs no change — `qscoutUrl` is already absolute (built from `siteUrl`), so it matches as-is.

### `/scholarships` — reading the highlight target

Extends the *existing* mount-time query-param effect (`app/scholarships/page.tsx`, the effect that already reads `?view=` via `new URLSearchParams(window.location.search)` — no new pattern introduced):

```ts
const [highlightTarget, setHighlightTarget] = useState<{ id: string; kind: "static" | "catalogue" } | null>(null);
const [glowingId, setGlowingId] = useState<string | null>(null);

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

A highlight param takes priority over `?view=` when both are somehow present (early `return` skips the `?view=` branch).

### `/scholarships` — finding the page, then the card

Two more effects, both reusing values the component already computes (`orderedCards`, `activePage`, `paginatedCards`, `pageSize`) rather than re-deriving any sort/filter logic:

```ts
// Once catalogue data has loaded and view is "all", find the target's real position
// in the already-sorted/filtered list, and jump to the page that contains it.
useEffect(() => {
  if (!highlightTarget) return;
  const index = orderedCards.findIndex((item) =>
    item.kind === highlightTarget.kind &&
    (item.kind === "static" ? item.scholarship.id : item.award.id) === highlightTarget.id
  );
  if (index === -1) return; // catalogue still loading, or genuinely not found — effect re-runs when orderedCards changes
  setPage(Math.floor(index / pageSize) + 1);
}, [highlightTarget, orderedCards]);

// Once that page has actually rendered the card, scroll to it and glow it once.
useEffect(() => {
  if (!highlightTarget) return;
  const cardId = `card-${highlightTarget.kind}-${highlightTarget.id}`;
  const node = document.getElementById(cardId);
  if (!node) return; // this page hasn't rendered the target card yet — retries as activePage/paginatedCards change
  node.scrollIntoView({ behavior: "smooth", block: "center" });
  setGlowingId(cardId);
  setHighlightTarget(null); // one-shot: stop searching once found
  const timeout = setTimeout(() => setGlowingId(null), 4000);
  return () => clearTimeout(timeout);
}, [highlightTarget, activePage, paginatedCards]);
```

Each card (both `ScholarshipCard` for static scholarships and `CatalogueCard` for catalogue awards) needs a stable DOM `id` — `card-static-${scholarship.id}` / `card-catalogue-${award.id}` — and an `isGlowing` boolean prop (`glowingId === cardId`), computed by the parent and passed down the same way `saved`/`onToggleSave` already are.

### The glow

Rather than touching `border-color` or `box-shadow` — both already carry per-status meaning (`.scholarship-match-card.match`/`.review`/`.not-eligible` each style them differently) — the glow uses `outline`, which layers visually on top without disturbing anything else about the card or needing to know its resting-state values:

```css
@keyframes qscout-highlight-glow{0%{outline-color:rgba(255,255,255,.95)}100%{outline-color:rgba(255,255,255,0)}}
.scholarship-match-card.highlight-glow{outline:3px solid rgba(255,255,255,.95);outline-offset:3px;animation:qscout-highlight-glow 4s ease-out forwards}
```

Pure CSS fade; the `setTimeout` in the effect above just clears the React-side class afterward so the animation doesn't replay on an unrelated re-render.

### Edge cases

- **Award not found** (a stale link if the daily scrape deactivated the award since the chat reply was generated, or a malformed id): the index search never resolves, `highlightTarget` never clears, no page jump or glow happens — the student lands on "All routes" with the catalogue otherwise fully functional. No error state.
- **Saved / Recommended / Needs review tabs**: irrelevant, since a highlight param always forces "All routes," which contains every award regardless of match status.
- **Anonymous or profile-incomplete browsing**: unaffected — finding an award by id doesn't depend on match status or profile completeness.
- **Back/forward, bookmarking, or re-sharing a `?highlight=...` link**: replays the same reveal + glow every time, since the params are never stripped from the URL. Treated as consistent/reproducible behavior, not a bug.

## Testing / verification

`scripts/check-chat-prompt.mts` already exists and covers `buildSystemPrompt` — extended rather than replaced:
- Its `award` fixture gains a `qscoutUrl` field (required by the widened type).
- New assertions: the built prompt contains that `qscoutUrl`; it still contains the original `sourceUrl` (kept for grounding, unchanged assertion); the citation instruction text now references the QScout page rather than the source URL.

Everything else — query-param parsing, the two-stage page/scroll effect choreography, the CSS glow — is UI/interaction behavior with no automated test coverage in this repo's convention (matches every other UI-only change in this project). Manual verification:
1. Ask the chat assistant a question that names a specific award (catalogue-sourced), click the resulting link, and confirm: same-tab navigation to `/scholarships`, automatic switch to "All routes," correct page, smooth scroll, and the white glow appearing then fading after a few seconds.
2. Repeat for a static scholarship (e.g. ask about one of the 7 named scholarships) to confirm the `highlightKind=static` path works identically.
3. Confirm the chat's disclaimer/official-source language is unaffected, and that the award's real Queen's page is still reachable from the QScout page the student lands on (via the existing official-link UI already on each card/eligibility view).
4. Confirm a manually-constructed `?highlight=does-not-exist&highlightKind=catalogue` URL lands cleanly on "All routes" with no error and no infinite retry loop.
