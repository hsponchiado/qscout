# Scholarship catalogue persistence design

## Problem

`GET /api/scholarships` (`app/api/scholarships/route.ts`) re-fetches and re-parses all 4 Queen's source pages on every cache miss (Next.js `revalidate: 86400`, i.e. up to once per day per source, but from cold — a fresh deploy, a Vercel cache eviction — every request pays the full scrape-and-parse cost). There is no persisted catalogue: nothing is stored anywhere, so a source outage (already observed in this project's own build logs: `No scholarship headings found for .../automatic-awards`) simply drops that source's awards from the response with no history and no fallback to what was previously known good.

This spec replaces the live-fetch-per-request model with a scraped-and-persisted catalogue in the project's existing Supabase/Postgres database, scraped once daily by a new Vercel Cron job. The parsing logic itself is unchanged — this is a storage and scheduling change, not a re-write of how scholarship data is extracted from Queen's HTML.

## Scope

**In scope:**
- A new `scholarships` table in `supabase/schema.sql`, storing the same shape `CatalogueAward` already has today.
- A new `app/api/cron/scrape-scholarships/route.ts` Vercel Cron endpoint (daily), reusing the existing parser to scrape all 4 sources and upsert results.
- Partial-failure-aware deactivation: an award only gets marked inactive when its own source succeeded and no longer lists it — a source that fails to fetch/parse leaves its existing rows untouched.
- `GET /api/scholarships` rewritten to read from `scholarships` instead of live-fetching, returning the same JSON shape (`{ sourceUrl, fetchedAt, scholarships }`) so no downstream consumer changes.
- A pure, exported `computeDeactivationIds` function plus a matching `scripts/check-scholarship-sync.mts` self-check, following this repo's existing `scripts/check-*.mts` convention.

**Out of scope:**
- **MongoDB.** Considered and rejected: the project already runs Postgres via Supabase, and a second database with no other consumer would be pure duplication for this feature. (See "Why not MongoDB" below.)
- **LLM-assisted cleaning.** The existing deterministic HTML/regex parser (`clean()`, `parseAwards()`) is kept exactly as-is. Adding an LLM extraction step was considered and rejected — it would introduce a hallucination surface into a product that explicitly promises "never invent a requirement, deadline, dollar value, or GPA threshold" (`CLAUDE.md` product principles).
- **Change history / audit log.** `scholarships` is a current-snapshot table (one row per award, overwritten in place). No second table recording prior versions of a field. Can be added later without a schema redesign if ever needed.
- **Fuzzy/resilient award identity across scrapes.** The primary key stays the same deterministic `slug(section + title)` id the app already computes and already stores in `saved_scholarships.award_id`. A title or section edit on Queen's site produces a "new" id (rare in practice); no attempt is made to detect and re-map renamed awards.
- **Manual/on-demand scrape trigger.** Only the daily cron. Bootstrapping the table after the migration deploys is done by manually calling the same cron endpoint once (see "Bootstrap" below) — not a separate script or UI control.
- **Alerting on scrape failure.** Failures are logged (`console.error`), matching the existing `deadline-reminders` cron's pattern. No email/Slack notification.
- **Any change to the parsing logic itself** — `clean()`, `parseAwards()`, the 4 `sources` entries, the accordion-heading detection, the dedup-by-title merge. All of it moves file but is not rewritten.
- **Any UI change.** `/scholarships`, `/eligibility`, the chat route, and the deadline-reminders cron all keep consuming `GET /api/scholarships` exactly as they do today.

### Why not MongoDB

Adding MongoDB here would mean running two databases for one app, with Mongo serving no other feature — every other piece of QScout's data (`profiles`, `saved_scholarships`, `opportunity_feedback`) is already in Postgres. That's a real cost (two sets of credentials, two client libraries, two things that can go down) for no functional gain over using the database already in place. It also doesn't hold up under the most obvious interview follow-up ("why two databases?"). The genuine, demonstrable skills a scrape → clean → persist pipeline is meant to show — scraping resilience, scheduled ingestion, data modeling, safe upserts — are fully present using Postgres.

## Design

### Schema

Appended to `supabase/schema.sql`, following the file's existing style (a plain `create table`, RLS enabled, comment explaining the write policy — matching the pattern already used for `opportunities`):

```sql
create table scholarships (
  id text primary key,                  -- same deterministic slug already used as CatalogueAward.id
  section text not null,
  title text not null,
  details text not null,
  source_url text not null,
  source_label text not null,
  application_required boolean not null,
  audience text,
  is_active boolean not null default true,
  first_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Shared public catalogue with no per-user owner column: readable by anyone,
-- writable only via the service-role key (the scrape cron), so no
-- insert/update/delete policy is defined here — matches the `opportunities` pattern.
alter table scholarships enable row level security;
create policy "scholarships are publicly readable" on scholarships for select using (true);
```

Field-for-field, this mirrors the `CatalogueAward` type in `app/lib/catalogue-matching.ts` (`id`, `section`, `title`, `details`, `sourceUrl`, `sourceLabel`, `applicationRequired`, `audience`) plus three bookkeeping columns. Nothing in `catalogue-matching.ts`, `deadline.ts`, or the chat grounding code needs to change — they consume the same shape, just sourced from a DB row instead of a live-parsed object.

`is_active` exists so a scrape that no longer finds an award doesn't delete its row: `saved_scholarships.award_id` and the deadline-reminders cron's catalogue lookup both reference awards by this id, and a hard delete would silently orphan them (a saved award vanishing from a student's Saved tab, or a pending reminder erroring out). An inactive award simply stops appearing in the public catalogue (the RLS `select` policy already filters to `is_active = true`) while staying resolvable by id for anyone who saved it.

The existing `opportunities` table is untouched — it's dead schema from the pre-scholarship-pivot general-opportunity feed (per `CLAUDE.md`'s note that those routes were removed), unrelated to this feature, and out of scope to clean up here.

### Parser relocation

Move `clean()`, `parseAwards()`, the `Source` type, the `sources` array, `fetchSource()`, `mergeAwards()`, and the `TaggedAward` type out of `app/api/scholarships/route.ts` into `app/lib/scholarship-scraper.ts`, exporting one function:

```ts
export async function scrapeAllSources(): Promise<{
  succeeded: TaggedAward[];   // flat: every award already carries its own sourceUrl
  succeededUrls: string[];   // source URLs that succeeded this run
  failedUrls: string[];      // source URLs that threw (network error, non-2xx, zero headings found)
}>
```

This is a pure relocation — `Promise.allSettled` across the 4 sources, per-source try/catch, the "throw if a source parses to zero awards" guard, and the accordion-heading detection all move unchanged. The function now returns per-source success/failure explicitly (today's route only logs failures and silently drops them from the merged result) so the cron route can act on that distinction.

### Cron endpoint

New `app/api/cron/scrape-scholarships/route.ts`, `GET` handler, same auth pattern as the existing `deadline-reminders` cron:

```ts
const cronSecret = process.env.CRON_SECRET;
const authHeader = request.headers.get("authorization");
if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
```

1. Call `scrapeAllSources()`.
2. If `succeeded` is empty (every source failed): log it, return `{ upserted: 0, deactivated: 0, failedUrls }`, touch nothing in the table. This is the "keep serving last-known-good data" behavior.
3. Otherwise, map each award in `succeeded` to a `scholarships` row (`is_active: true`, `updated_at: now()`), and write them in a single batch:
   ```ts
   await supabase.from("scholarships").upsert(rows, { onConflict: "id" });
   ```
   One SQL statement (`INSERT ... ON CONFLICT DO UPDATE`), not a loop of individual writes — avoids any partial-write state within this step.
4. Compute which existing rows to deactivate with the pure function below, restricted to `succeededUrls` only, then:
   ```ts
   await supabase.from("scholarships").update({ is_active: false }).in("id", deactivateIds);
   ```
5. Return `{ upserted: rows.length, deactivated: deactivateIds.length, failedUrls }` as JSON (visible in Vercel's function logs, matching the existing cron's response-shape convention).

**The deactivation function** (`app/lib/scholarship-sync.ts`), pure and unit-testable without Supabase:

```ts
export function computeDeactivationIds(
  existingRows: { id: string; sourceUrl: string; isActive: boolean }[],
  succeededUrls: string[],
  scrapedIds: Set<string>
): string[] {
  const succeeded = new Set(succeededUrls);
  return existingRows
    .filter((row) => row.isActive && succeeded.has(row.sourceUrl) && !scrapedIds.has(row.id))
    .map((row) => row.id);
}
```

An existing active row is deactivated only when its `sourceUrl` is one of this run's successful sources *and* its id wasn't in that source's results. A row from a source that failed this run, or one already inactive, is never touched.

The cron route fetches `id, source_url, is_active` from `scholarships` (a plain `select`, not the full row) and maps each Postgres record's snake_case columns to this function's camelCase parameter shape before calling it — the same kind of small mapping step as `toCatalogueAward` in the `GET` route below, just in the other direction.

### `GET /api/scholarships`

Rewritten to a thin read:

```ts
const { data, error } = await supabase
  .from("scholarships")
  .select("*")
  .eq("is_active", true);

if (error || !data || data.length === 0) {
  return NextResponse.json({ error: "Unable to load the scholarship catalogue." }, { status: 502 });
}

const fetchedAt = data.reduce((latest, row) => (row.updated_at > latest ? row.updated_at : latest), data[0].updated_at);
const scholarships = data.map(toCatalogueAward); // snake_case columns -> camelCase CatalogueAward shape

return NextResponse.json({ sourceUrl: sources[0].url, fetchedAt, scholarships });
```

Same response shape as today (`sourceUrl`, `fetchedAt`, `scholarships`), same 502-on-failure behavior, so `app/scholarships/page.tsx`, the chat route, and the deadline-reminders cron all keep working unmodified. `fetchedAt` is the real max `updated_at` across returned rows (not the read time), so the catalogue page's "updated 8/17/2026" label stays accurate to when data actually last changed.

### Bootstrap

No separate seed script. After the schema migration is applied, the table is populated by calling the cron endpoint once by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<deployment>/api/cron/scrape-scholarships
```

Same code path as every subsequent scheduled run — nothing extra to build or maintain for the "first populate" case.

### `vercel.json`

Add a second cron entry alongside the existing `deadline-reminders` one:

```json
{
  "crons": [
    { "path": "/api/cron/deadline-reminders", "schedule": "0 13 * * *" },
    { "path": "/api/cron/scrape-scholarships", "schedule": "0 7 * * *" }
  ]
}
```

Scrape runs at 07:00 UTC, ahead of the 13:00 UTC reminder run, so a reminder email always reflects that day's freshest catalogue data.

### Error handling

- A single source failing to fetch/parse (network error, non-2xx, or the existing "zero headings found" guard) is caught inside `scrapeAllSources()` and reported via `failedUrls` — it does not throw out of the cron route, does not deactivate that source's rows, and does not block the other 3 sources from upserting normally.
- All sources failing is a full no-op run: nothing upserted, nothing deactivated, logged and returned in the response body. The table keeps serving whatever it had from the last successful run.
- The batch `upsert` and the `update ... is_active = false` are two separate calls; if the second fails after the first succeeds, newly-scraped/updated awards are still correct (the upsert already landed) and the deactivation simply retries cleanly on the next day's run (a no-longer-listed award just stays `is_active = true` one extra day — never a security or correctness issue, only a one-day-stale removal).
- `GET /api/scholarships` returns the same `502` shape on any read failure that it returns today when every live source fails, so the frontend's existing error handling needs no changes.

## Testing / verification

Matches this repo's existing convention — no test framework is installed; verification is `npm run build` / `npm run lint` plus assert-based `scripts/check-*.mts` scripts and a manual-flow checklist (`CLAUDE.md`'s "Verification before handing off a change").

- New `scripts/check-scholarship-sync.mts`, exercising `computeDeactivationIds` directly:
  - An award missing from a succeeded source's results is deactivated.
  - An award from a *failed* source is left active even though it's absent from `scrapedIds`.
  - An award still present in its source's results stays active.
  - An already-inactive row is never re-included (nothing to deactivate twice).
  - Two sources, one succeeding and one failing in the same run, only affects the succeeding one's rows.
- Manual verification, added to `CLAUDE.md`'s existing checklist:
  1. Apply the schema migration, then manually trigger `GET /api/cron/scrape-scholarships` with the correct `CRON_SECRET` header; confirm the `scholarships` table populates.
  2. Open `/scholarships` and confirm it renders identically to before this change (same award count, same search/filter/pagination behavior).
  3. Temporarily point one source URL at a 404 (or otherwise force a parse failure) and re-trigger the cron; confirm that source's existing rows stay active and unchanged, and the other 3 sources still update normally.
  4. Save a scholarship, then re-trigger the cron with all sources succeeding but that award's title changed so it no longer matches; confirm the row flips to `is_active = false` rather than being deleted, and the saved-scholarship reference still resolves (doesn't crash the Saved tab or the reminders cron).
  5. Confirm the deadline-reminders cron still runs correctly against the new `/api/scholarships` (it calls that route internally, unchanged).
