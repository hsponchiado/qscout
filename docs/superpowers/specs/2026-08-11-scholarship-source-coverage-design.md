# Scholarship source coverage design

## Problem

QScout's live catalogue (`/api/scholarships`) currently scrapes exactly one official Queen's page — the current-students "Scholarships & Awards" catalogue (~89 awards). CLAUDE.md already lists broader official coverage as a known limitation and a good next investment. A web research pass found several other official Queen's registrar pages with real, described awards that are not pulled into QScout at all.

Research also found that "add all Queen's scholarships" is a much bigger surface than it first appears: some candidate pages are pure navigation/portal pages with no award data of their own, and the pages that do link out to per-faculty sub-pages contain hundreds of narrow, thinly-described named funds (e.g. the Arts & Science in-course scholarships sub-page alone has ~250 entries). Pulling all of that in now would 10x the catalogue with mostly low-signal entries and a large, fragile source list. This design intentionally limits scope to a curated tier: the highest-signal additional pages only.

## Scope

**In scope** — four total fetch sources for `/api/scholarships` (one existing, three new):

| # | Status | URL | Section(s) kept | Audience | Application |
|---|---|---|---|---|---|
| 1 | existing, unchanged | `.../application-required/current-students/scholarships-awards` | all sections (current behavior) | any | required |
| 2 | new | `.../no-application-required/future-students/automatic-awards` | "Named Awards" (~21 awards) | entering-undergrad only | automatic |
| 3 | new | `.../no-application-required/current-students` | "Open to All Current Students" (~11 awards) | any | automatic |
| 4 | new | `.../application-required/future-students/admission-bursaries/any-faculty-school` | "Named Undergraduate Admission Bursaries" (~70 awards) | entering-undergrad only | required |

Net effect: catalogue grows from ~89 to roughly ~190 awards.

**Explicitly out of scope** (real gaps, deliberately deferred, not part of this change):

- The "faculty-specific" admission bursaries sub-page (~150 awards) and "regional/high-school" admission bursaries sub-page (~35 awards).
- Per-faculty in-course scholarship sub-pages linked from the no-application-required current-students page (Arts & Science ~250, plus Commerce, Engineering, Education, Nursing, Athletics — each a similar-sized list).
- Exchange & Bader College awards.
- Any non-Queen's / external scholarship source.
- Automated parser fixture tests.
- Saved scholarships, deadline reminders, cross-device answer sync, catalogue change detection — unrelated future features noted during brainstorming but not built here.

## Why these four sources are safe to parse

All four pages are built on the same CMS template already relied on by the existing parser: award names appear as `<h3>` headings nested under `<h2>` section headings, each followed by a real descriptive paragraph (verified by fetching raw HTML and inspecting the markup around sample awards on each page — not just headings). This was confirmed by checking that pages which looked structurally similar but turned out to be pure link portals (e.g. `application-required/future-students`, `application-required/future-students/other-awards`) have **no** award headings at all — only navigation and process copy — and are correctly excluded from scope rather than mis-parsed as empty awards.

One nuance: the `no-application-required/current-students` page has a "Faculty Specific" `<h2>` section whose `<h3>` children (e.g. "Arts & Science", "Commerce") are not real awards — they're bare links out to the per-faculty sub-pages that are out of scope. The section-allowlist mechanism below is what excludes these safely.

## Data layer changes (`app/api/scholarships/route.ts`)

Replace the single hardcoded `sourceUrl` constant with a `SOURCES` config array:

```ts
type Source = {
  url: string;
  sectionAllowlist?: string[]; // when set, keep only awards whose <h2> section text is in this list
  sourceLabel: string;         // short human-readable label shown on award cards
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};
```

- Fetch all sources in parallel with `Promise.allSettled`. A single source failing no longer fails the whole route (today, any fetch error 502s everything); only a total wipeout (zero sources succeeded) returns 502. This is a direct consequence of having multiple sources, not a separate feature.
- Reuse the existing `parseAwards(html)` function unchanged for every source. After parsing, filter to `sectionAllowlist` when the source defines one — this is the mechanism that drops the "Faculty Specific" link-only entries and any other off-target headings (e.g. "Thank Your Donor", "Related Pages", "Eligibility") without needing a manually maintained noise-title blocklist, because those headings simply aren't in the allowlist.
- Tag each parsed award with `sourceUrl`, `sourceLabel`, `applicationRequired`, and `audience` from its source config.
- Merge all sources' awards into one array and extend the existing title-based dedup `Map` (currently scoped to a single page's `parseAwards` call) to run across the merged, multi-source list, so the same award named on two different pages collapses into one entry exactly as same-page duplicates already do.
- Response shape gains nothing structurally new beyond the per-award fields above; `fetchedAt` and `sourceUrl` (top-level) can stay as today for backward compatibility, though the top-level `sourceUrl` becomes less meaningful with multiple sources and can be dropped or repurposed as "primary source" — implementation detail, not a contract other code depends on today.

## Matching changes (`app/scholarships/page.tsx`)

- `CatalogueAward` type gains: `sourceUrl: string`, `sourceLabel: string`, `applicationRequired: boolean`, `audience?: "entering-undergrad"`.
- `initiallyLooksEligible(award, context)` gains one condition: `if (award.audience === "entering-undergrad" && context.studyStage !== "entering-undergrad") return false;`. Awards without an `audience` tag (the existing 89 plus the new no-application-required current-students awards) are unaffected — they keep showing regardless of study stage, exactly as today. This means the change carries zero regression risk to the existing catalogue's visibility behavior.
- No changes to `catalogueQuestions`, `catalogueRelevance`, or `catalogueEvaluation` — the new awards flow through the same generic text-based question generation and matching heuristics as the existing 89.

## UI changes (`CatalogueCard` in `app/scholarships/page.tsx`)

- Add a third meta line: `<span><b>Source:</b> {award.sourceLabel}</span>`, alongside the existing "Profile fit" and "Application clue" spans.
- When `award.applicationRequired` is `false`, replace the "Application clue" value with a fixed sentence ("This is an automatic award — Queen's considers you without a separate application.") instead of running the existing regex-based hint extractor, which is tuned for pages that describe an actual application process and could otherwise produce a misleading hint on an automatic-award page.
- The "View official Queen's scholarship page" link shown on matched (`status === "match"`) catalogue cards changes its `href` from the single generic `officialScholarshipsUrl` constant to `award.sourceUrl`, so students land on the actual page an award came from rather than always the one main catalogue page. The static six flagship scholarships keep linking to `officialScholarshipsUrl` as today (unchanged).
- The catalogue toolbar (`scholarship-catalogue-toolbar`) adds the `fetchedAt` freshness date to its status text, e.g. "184 awards loaded from the published catalogue · updated Aug 11, 2026." The API already returns `fetchedAt`; today the UI receives but discards it.

## Error handling

- Per-source fetch failures are tolerated (see Data layer changes above); the catalogue shows whatever sources succeeded.
- Total failure (all four sources unreachable) keeps today's behavior: `502` with an error message, and the client's existing `catalogueStatus === "offline"` fallback UI.
- No new error states are introduced in the client; `catalogueStatus` stays a three-value `"loading" | "ready" | "offline"`.

## Testing / verification

No new automated test framework is introduced (explicitly out of scope per product owner decision during brainstorming). Verification follows CLAUDE.md's existing checklist:

- `npm run build`, `npm run lint`, `git diff --check`.
- Manually load `/scholarships` and confirm the awards count increases roughly in line with the ~100 new awards.
- Manually set an "entering first-year undergraduate" profile in onboarding/settings and confirm the new entrance-only awards (sources 2 and 4) appear; switch to "current undergraduate" and confirm they disappear.
- Confirm a no-application-required award (source 2 or 3) shows the fixed automatic-award sentence instead of a regex-derived application hint.
- Confirm a matched catalogue card's "View official source" link points at the award's actual source page, not always the same URL.
- Confirm the catalogue still functions (falls back to `catalogueStatus === "offline"` gracefully, not a crash) if a source URL is temporarily unreachable — this can be simulated by pointing one source at an invalid URL locally and confirming the other three still populate the catalogue.
