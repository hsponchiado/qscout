# Scholarship Catalogue Persistence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the live-fetch-and-reparse-on-every-request `GET /api/scholarships` with a daily-cron scrape into a new Supabase `scholarships` table, so the catalogue is persisted, resilient to source outages, and read with a thin DB query.

**Architecture:** The existing deterministic HTML parser moves, unchanged, from the route handler into a shared `app/lib/scholarship-scraper.ts`. A new daily Vercel Cron route calls it and upserts results into Postgres, deactivating (never deleting) awards a successful source no longer lists. `GET /api/scholarships` becomes a thin read from that table, returning the exact same JSON shape every existing consumer already expects.

**Tech Stack:** Next.js 15 App Router route handlers, Supabase (Postgres) via `@supabase/supabase-js`, Vercel Cron. No new dependencies.

## Global Constraints

- Zero changes to parsing logic (`clean()`, `parseAwards()`, the 4 `sources` entries, the accordion-heading detection, dedup-by-title merge) — relocation only.
- `CatalogueAward`'s shape (`app/lib/catalogue-matching.ts`) and `GET /api/scholarships`'s response shape (`{ sourceUrl, fetchedAt, scholarships }`) do not change — no downstream consumer (`app/scholarships/page.tsx`, `app/api/chat/route.ts`, `app/api/cron/deadline-reminders/route.ts`) is modified.
- No MongoDB, no LLM-assisted cleaning, no change-history table, no manual scrape-trigger UI, no new alerting — all explicitly out of scope per the spec.
- Award identity stays the existing deterministic `slug(section + title)` id — same primary key `saved_scholarships.award_id` already stores.
- Match this repo's existing conventions exactly: `scripts/check-*.mts` assert-based self-checks (no test framework installed), `console.error`-only failure logging (no alerting), manual row-shape mapping with `as` casts on Supabase query results (no generated Supabase types), the `CRON_SECRET` bearer-auth pattern already used by `app/api/cron/deadline-reminders/route.ts`.
- Verification before each task's commit: `npm run build` and `npm run lint` must both pass clean (per `CLAUDE.md`'s existing "Verification before handing off a change" section).

Spec: `docs/superpowers/specs/2026-08-18-scholarship-catalogue-persistence-design.md`

---

### Task 1: Schema — add the `scholarships` table

**Files:**
- Modify: `supabase/schema.sql` (append at end of file)

**Interfaces:**
- Produces: a `scholarships` table with columns `id text primary key, section text, title text, details text, source_url text, source_label text, application_required boolean, audience text, is_active boolean, first_seen_at timestamptz, updated_at timestamptz`. Task 4 writes to it; Task 5 reads from it.

- [ ] **Step 1: Append the table definition**

Add to the end of `supabase/schema.sql`:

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

- [ ] **Step 2: Apply the migration**

This project has no automated migration runner — schema changes are applied by hand (see `README.md`'s "To connect a Supabase project" section). Open the Supabase project's SQL editor and run the new block above (or the whole file, which is idempotent for the pre-existing tables via `if not exists`/`add column if not exists` guards; the new `create table scholarships` block will fail on a second run since it has no `if not exists` guard — that's fine, it's a one-time creation, matching how `opportunities` and `saved_scholarships` were originally added).

- [ ] **Step 3: Verify**

In the Supabase SQL editor, run `select * from scholarships limit 1;` and confirm it returns an empty result set with no error (proves the table and columns exist with the right names/types).

- [ ] **Step 4: Commit**

```bash
git add supabase/schema.sql
git commit -m "Add scholarships table for persisted catalogue storage"
```

---

### Task 2: Relocate the scraper into `app/lib/scholarship-scraper.ts`

**Files:**
- Create: `app/lib/scholarship-scraper.ts`
- Modify: `app/api/scholarships/route.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `export const sources: Source[]`, `export type TaggedAward`, `export function mergeAwards(groups: TaggedAward[][]): TaggedAward[]`, `export async function scrapeAllSources(): Promise<{ succeeded: TaggedAward[]; succeededUrls: string[]; failedUrls: string[] }>`. Tasks 4 and 5 both import from this file.

- [ ] **Step 1: Create `app/lib/scholarship-scraper.ts`**

Move `clean()`, `parseAwards()`, the `Source` type, the `sources` array, `fetchSource()`, `mergeAwards()`, and the `TaggedAward` type out of `app/api/scholarships/route.ts` verbatim, then add the new `scrapeAllSources()` orchestrator:

```ts
type Source = {
  url: string;
  sectionAllowlist?: string[];
  flatSectionTitle?: string;
  sourceLabel: string;
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};

export const sources: Source[] = [
  {
    url: "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards",
    sourceLabel: "Current students · Scholarships & Awards catalogue",
    applicationRequired: true,
  },
  {
    url: "https://www.queensu.ca/registrar/financial-aid/no-application-required/future-students/automatic-awards",
    sectionAllowlist: ["Named Awards"],
    sourceLabel: "Entering students · Automatic admission awards",
    applicationRequired: false,
    audience: "entering-undergrad",
  },
  {
    url: "https://www.queensu.ca/registrar/financial-aid/no-application-required/current-students",
    sectionAllowlist: ["Open to All Current Students"],
    sourceLabel: "Current students · No-application awards",
    applicationRequired: false,
  },
  {
    url: "https://www.queensu.ca/registrar/financial-aid/application-required/future-students/admission-bursaries/any-faculty-school",
    sectionAllowlist: ["Named Undergraduate Admission Bursaries"],
    flatSectionTitle: "Named Undergraduate Admission Bursaries",
    sourceLabel: "Entering students · Admission bursaries",
    applicationRequired: true,
    audience: "entering-undergrad",
  },
];

// Cache hint for the outbound fetch to each Queen's source page — unrelated to
// Next.js's route-segment `revalidate` export (that stays in route.ts).
const SOURCE_CACHE_SECONDS = 86400;

function clean(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&#39;/gi, "'")
    .replace(/&rsquo;|&apos;/gi, "’")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function parseAwards(html: string, flatSectionTitle?: string) {
  const headingPattern = /<h([23])\b([^>]*)>([\s\S]*?)<\/h\1>/gi;
  const headings = [...html.matchAll(headingPattern)];
  const awards: { id: string; section: string; title: string; details: string }[] = [];
  let section = "Open to all students";

  headings.forEach((heading, index) => {
    const level = heading[1];
    const attributes = heading[2];
    const title = clean(heading[3]);
    if (!title) return;
    // The live page wraps each real category (e.g. "Engineering and Applied Science
    // Students") in an accordion card whose heading is an <h3 class="mb-0">, not an
    // <h2> — individual award headings are plain <h3> with no class. Without this
    // check, only <h2> counted as a section boundary, so every accordion category
    // heading fell through as a regular (bogus) award and every real award inherited
    // whatever <h2> happened to appear earliest on the page.
    const isAccordionCategory = level === "3" && /\bclass="[^"]*\bmb-0\b[^"]*"/.test(attributes);
    const isSectionHeading = flatSectionTitle ? title === flatSectionTitle : (level === "2" || isAccordionCategory);
    if (isSectionHeading) {
      section = title;
      return;
    }
    if (["Related Pages", "Scholarships & Awards", "Thank Your Donor", "Automatic Awards"].includes(title)) return;
    const start = (heading.index ?? 0) + heading[0].length;
    const end = headings[index + 1]?.index ?? html.length;
    const details = clean(html.slice(start, end));
    if (!details) return;
    const id = `${section}-${title}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    awards.push({ id, section, title, details });
  });

  const unique = new Map<string, (typeof awards)[number]>();
  for (const award of awards) {
    const key = award.title.toLowerCase().replace(/\s+/g, " ").trim();
    const existing = unique.get(key);
    if (existing) {
      existing.section = existing.section === award.section ? existing.section : `${existing.section} · ${award.section}`;
      if (award.details.length > existing.details.length) existing.details = award.details;
    } else {
      unique.set(key, award);
    }
  }
  return [...unique.values()];
}

export type TaggedAward = ReturnType<typeof parseAwards>[number] & {
  sourceUrl: string;
  sourceLabel: string;
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};

async function fetchSource(source: Source): Promise<TaggedAward[]> {
  const response = await fetch(source.url, { next: { revalidate: SOURCE_CACHE_SECONDS } });
  if (!response.ok) throw new Error(`Source returned ${response.status}: ${source.url}`);
  const html = await response.text();
  const awards = parseAwards(html, source.flatSectionTitle);
  const filtered = source.sectionAllowlist
    ? awards.filter((award) => source.sectionAllowlist!.includes(award.section))
    : awards;
  if (filtered.length === 0) throw new Error(`No scholarship headings found for ${source.url}`);
  return filtered.map((award) => ({
    ...award,
    sourceUrl: source.url,
    sourceLabel: source.sourceLabel,
    applicationRequired: source.applicationRequired,
    audience: source.audience,
  }));
}

export function mergeAwards(groups: TaggedAward[][]) {
  const unique = new Map<string, TaggedAward>();
  for (const award of groups.flat()) {
    const key = award.title.toLowerCase().replace(/\s+/g, " ").trim();
    const existing = unique.get(key);
    if (existing) {
      existing.section = existing.section === award.section ? existing.section : `${existing.section} · ${award.section}`;
      if (award.details.length > existing.details.length) existing.details = award.details;
    } else {
      unique.set(key, award);
    }
  }
  return [...unique.values()];
}

/**
 * Scrapes all 4 sources. Never throws: a failing source is reported in
 * `failedUrls` instead, so callers can distinguish "this source has nothing
 * new" from "this source is down right now."
 */
export async function scrapeAllSources(): Promise<{
  succeeded: TaggedAward[];
  succeededUrls: string[];
  failedUrls: string[];
}> {
  const results = await Promise.allSettled(sources.map((source) => fetchSource(source)));
  const succeededUrls: string[] = [];
  const failedUrls: string[] = [];
  const groups: TaggedAward[][] = [];

  results.forEach((result, index) => {
    const source = sources[index];
    if (result.status === "fulfilled") {
      succeededUrls.push(source.url);
      groups.push(result.value);
    } else {
      failedUrls.push(source.url);
      console.error(`[scholarship-scraper] source failed: ${source.url}`, result.reason);
    }
  });

  return { succeeded: mergeAwards(groups), succeededUrls, failedUrls };
}
```

- [ ] **Step 2: Rewrite `app/api/scholarships/route.ts` to use it**

Replace the entire file with:

```ts
import { NextResponse } from "next/server";
import { sources, scrapeAllSources } from "../../lib/scholarship-scraper";

export const revalidate = 86400;

export async function GET() {
  const { succeeded, failedUrls } = await scrapeAllSources();
  for (const url of failedUrls) console.error(`[scholarships] source failed: ${url}`);

  if (succeeded.length === 0) {
    return NextResponse.json({ error: "Unable to load the scholarship catalogue." }, { status: 502 });
  }

  return NextResponse.json({ sourceUrl: sources[0].url, fetchedAt: new Date().toISOString(), scholarships: succeeded });
}
```

This is behaviorally identical to the original handler: same 502 condition (no source succeeded), same merged/deduped award list, same response shape. `scrapeAllSources()` isn't yet wired to Supabase — that starts in Task 4.

- [ ] **Step 3: Build and lint**

```bash
npm run build
npm run lint
```

Expected: both pass with no new errors (pre-existing warnings unrelated to this change, e.g. `onAnswer` unused-var warnings in `app/scholarships/page.tsx`, are fine).

- [ ] **Step 4: Manual verification**

```bash
npm run dev
curl -s http://localhost:3000/api/scholarships | head -c 500
```

Expected: JSON starting with `{"sourceUrl":"https://www.queensu.ca/...","fetchedAt":"...","scholarships":[...`. Compare the total award count (`curl -s http://localhost:3000/api/scholarships | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).scholarships.length))"`) against the count from before this change — should be unchanged.

- [ ] **Step 5: Commit**

```bash
git add app/lib/scholarship-scraper.ts app/api/scholarships/route.ts
git commit -m "Relocate scholarship scraper into app/lib/scholarship-scraper.ts"
```

---

### Task 3: Pure deactivation-id logic + self-check

**Files:**
- Create: `app/lib/scholarship-sync.ts`
- Create: `scripts/check-scholarship-sync.mts`

**Interfaces:**
- Consumes: nothing from earlier tasks (pure, standalone).
- Produces: `export type ExistingScholarshipRow = { id: string; sourceUrl: string; isActive: boolean }`, `export function computeDeactivationIds(existingRows: ExistingScholarshipRow[], succeededUrls: string[], scrapedIds: Set<string>): string[]`. Task 4 imports both.

- [ ] **Step 1: Write the failing check script**

Create `scripts/check-scholarship-sync.mts`:

```ts
// Run with: npx tsx scripts/check-scholarship-sync.mts
import { computeDeactivationIds, type ExistingScholarshipRow } from "../app/lib/scholarship-sync.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

// An award missing from a succeeded source's results is deactivated.
const rows1: ExistingScholarshipRow[] = [{ id: "award-a", sourceUrl: "https://a.example", isActive: true }];
check(
  "missing award from a succeeded source is deactivated",
  computeDeactivationIds(rows1, ["https://a.example"], new Set()).length === 1
);

// An award from a source that failed this run is left active, even though
// it's absent from scrapedIds (the scrape never ran for it).
const rows2: ExistingScholarshipRow[] = [{ id: "award-b", sourceUrl: "https://b.example", isActive: true }];
check(
  "award from a failed source is not deactivated",
  computeDeactivationIds(rows2, [], new Set()).length === 0
);

// An award still present in its (succeeded) source's results stays active.
const rows3: ExistingScholarshipRow[] = [{ id: "award-c", sourceUrl: "https://c.example", isActive: true }];
check(
  "award still present in scrape results stays active",
  computeDeactivationIds(rows3, ["https://c.example"], new Set(["award-c"])).length === 0
);

// An already-inactive row is never re-included in the deactivation list.
const rows4: ExistingScholarshipRow[] = [{ id: "award-d", sourceUrl: "https://d.example", isActive: false }];
check(
  "already-inactive row is not re-included",
  computeDeactivationIds(rows4, ["https://d.example"], new Set()).length === 0
);

// Two sources in the same run, one succeeding and one failing: only the
// succeeding source's missing award gets deactivated.
const rows5: ExistingScholarshipRow[] = [
  { id: "award-e", sourceUrl: "https://e.example", isActive: true },
  { id: "award-f", sourceUrl: "https://f.example", isActive: true },
];
const result5 = computeDeactivationIds(rows5, ["https://e.example"], new Set());
check(
  "mixed success/failure run: only the succeeded source's missing award is deactivated",
  result5.length === 1 && result5[0] === "award-e"
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 2: Run it to verify it fails**

```bash
npx tsx scripts/check-scholarship-sync.mts
```

Expected: fails to run, with an error resolving `../app/lib/scholarship-sync.ts` (the file doesn't exist yet).

- [ ] **Step 3: Implement `app/lib/scholarship-sync.ts`**

```ts
export type ExistingScholarshipRow = {
  id: string;
  sourceUrl: string;
  isActive: boolean;
};

/**
 * Which existing active rows should flip to inactive after a scrape run.
 * A row is only deactivated when its own source succeeded this run and no
 * longer lists it — a row belonging to a source that failed to fetch/parse
 * is left untouched, so a transient outage never deactivates real awards.
 */
export function computeDeactivationIds(
  existingRows: ExistingScholarshipRow[],
  succeededUrls: string[],
  scrapedIds: Set<string>
): string[] {
  const succeeded = new Set(succeededUrls);
  return existingRows
    .filter((row) => row.isActive && succeeded.has(row.sourceUrl) && !scrapedIds.has(row.id))
    .map((row) => row.id);
}
```

- [ ] **Step 4: Run it to verify it passes**

```bash
npx tsx scripts/check-scholarship-sync.mts
```

Expected: 5 `PASS:` lines, then `All checks passed.`, exit code 0.

- [ ] **Step 5: Build and lint**

```bash
npm run build
npm run lint
```

Expected: both pass clean.

- [ ] **Step 6: Commit**

```bash
git add app/lib/scholarship-sync.ts scripts/check-scholarship-sync.mts
git commit -m "Add pure deactivation-id logic for the scholarship sync cron"
```

---

### Task 4: Daily scrape cron route

**Files:**
- Create: `app/api/cron/scrape-scholarships/route.ts`
- Modify: `vercel.json`

**Interfaces:**
- Consumes: `scrapeAllSources`, `TaggedAward`, `sources` from `app/lib/scholarship-scraper.ts` (Task 2); `computeDeactivationIds`, `ExistingScholarshipRow` from `app/lib/scholarship-sync.ts` (Task 3); `getSupabaseAdminClient` from `app/lib/supabase-admin.ts` (existing).
- Produces: `GET /api/cron/scrape-scholarships`, authenticated the same way as `/api/cron/deadline-reminders`, returning `{ upserted: number; deactivated: number; failedUrls: string[] }`.

- [ ] **Step 1: Create the cron route**

```ts
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../../lib/supabase-admin";
import { scrapeAllSources, type TaggedAward } from "../../../lib/scholarship-scraper";
import { computeDeactivationIds, type ExistingScholarshipRow } from "../../../lib/scholarship-sync";

function toScholarshipRow(award: TaggedAward) {
  return {
    id: award.id,
    section: award.section,
    title: award.title,
    details: award.details,
    source_url: award.sourceUrl,
    source_label: award.sourceLabel,
    application_required: award.applicationRequired,
    audience: award.audience ?? null,
    is_active: true,
    updated_at: new Date().toISOString(),
    // first_seen_at intentionally omitted: the column default (now()) applies
    // on insert, and omitting it from the upsert payload means an existing
    // row's first_seen_at is left untouched on conflict.
  };
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[scrape-scholarships] Supabase admin client is not configured (missing env vars)");
    return NextResponse.json({ upserted: 0, deactivated: 0, failedUrls: [] });
  }

  const { succeeded, succeededUrls, failedUrls } = await scrapeAllSources();

  if (succeeded.length === 0) {
    console.error("[scrape-scholarships] every source failed:", failedUrls);
    return NextResponse.json({ upserted: 0, deactivated: 0, failedUrls });
  }

  const rows = succeeded.map(toScholarshipRow);
  const { error: upsertError } = await supabase.from("scholarships").upsert(rows, { onConflict: "id" });
  if (upsertError) {
    console.error("[scrape-scholarships] upsert failed:", upsertError);
    return NextResponse.json({ upserted: 0, deactivated: 0, failedUrls }, { status: 500 });
  }

  const { data: existingRows, error: selectError } = await supabase
    .from("scholarships")
    .select("id, source_url, is_active");
  if (selectError || !existingRows) {
    console.error("[scrape-scholarships] failed to read existing rows for deactivation:", selectError);
    return NextResponse.json({ upserted: rows.length, deactivated: 0, failedUrls });
  }

  const existing: ExistingScholarshipRow[] = existingRows.map((row) => ({
    id: row.id as string,
    sourceUrl: row.source_url as string,
    isActive: row.is_active as boolean,
  }));
  const scrapedIds = new Set(succeeded.map((award) => award.id));
  const deactivateIds = computeDeactivationIds(existing, succeededUrls, scrapedIds);

  if (deactivateIds.length > 0) {
    const { error: deactivateError } = await supabase
      .from("scholarships")
      .update({ is_active: false })
      .in("id", deactivateIds);
    if (deactivateError) {
      console.error("[scrape-scholarships] deactivation failed:", deactivateError);
      return NextResponse.json({ upserted: rows.length, deactivated: 0, failedUrls }, { status: 500 });
    }
  }

  return NextResponse.json({ upserted: rows.length, deactivated: deactivateIds.length, failedUrls });
}
```

- [ ] **Step 2: Add the cron schedule**

Update `vercel.json`:

```json
{
  "crons": [
    { "path": "/api/cron/deadline-reminders", "schedule": "0 13 * * *" },
    { "path": "/api/cron/scrape-scholarships", "schedule": "0 7 * * *" }
  ]
}
```

07:00 UTC, ahead of the 13:00 UTC deadline-reminders run, so reminder emails reflect that day's freshest catalogue.

- [ ] **Step 3: Build and lint**

```bash
npm run build
npm run lint
```

Expected: both pass clean.

- [ ] **Step 4: Manual verification**

Requires Task 1's migration already applied and `CRON_SECRET`/`SUPABASE_SERVICE_ROLE_KEY` set in `.env.local`.

```bash
npm run dev
curl -s -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/scrape-scholarships
```

Expected: `{"upserted":<N>,"deactivated":0,"failedUrls":[]}` with `N` matching the award count from Task 2's verification. In the Supabase SQL editor, `select count(*) from scholarships where is_active = true;` should return the same `N`.

Then verify partial-failure handling: temporarily edit one entry in `app/lib/scholarship-scraper.ts`'s `sources` array to an invalid URL (e.g. append `/does-not-exist` to one `url`), re-run the same `curl` command, and confirm: `failedUrls` contains that one URL, `deactivated` is `0` (not the awards from the now-broken source — they stay active), and `select count(*) from scholarships where is_active = true` is unchanged. Revert the temporary edit afterward.

- [ ] **Step 5: Commit**

```bash
git add app/api/cron/scrape-scholarships/route.ts vercel.json
git commit -m "Add daily cron to scrape and persist the scholarship catalogue"
```

---

### Task 5: Rewrite `GET /api/scholarships` to read from Supabase

**Files:**
- Modify: `app/api/scholarships/route.ts`

**Interfaces:**
- Consumes: `sources` from `app/lib/scholarship-scraper.ts` (Task 2, just for `sources[0].url`); `getSupabaseAdminClient` from `app/lib/supabase-admin.ts`; `CatalogueAward` type from `app/lib/catalogue-matching.ts`.
- Produces: `GET /api/scholarships` returning `{ sourceUrl: string; fetchedAt: string; scholarships: CatalogueAward[] }`, identical shape to before, now DB-backed. No other file needs to change to consume it.

- [ ] **Step 1: Replace the route handler**

```ts
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../lib/supabase-admin";
import { sources } from "../../lib/scholarship-scraper";
import type { CatalogueAward } from "../../lib/catalogue-matching";

function toCatalogueAward(row: Record<string, unknown>): CatalogueAward {
  return {
    id: row.id as string,
    section: row.section as string,
    title: row.title as string,
    details: row.details as string,
    sourceUrl: row.source_url as string,
    sourceLabel: row.source_label as string,
    applicationRequired: row.application_required as boolean,
    audience: (row.audience as CatalogueAward["audience"]) ?? undefined,
  };
}

export async function GET() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[scholarships] Supabase admin client is not configured (missing env vars)");
    return NextResponse.json({ error: "Unable to load the scholarship catalogue." }, { status: 502 });
  }

  const { data, error } = await supabase.from("scholarships").select("*").eq("is_active", true);
  if (error || !data || data.length === 0) {
    console.error("[scholarships] failed to read scholarships table:", error);
    return NextResponse.json({ error: "Unable to load the scholarship catalogue." }, { status: 502 });
  }

  const fetchedAt = data.reduce(
    (latest: string, row) => ((row.updated_at as string) > latest ? (row.updated_at as string) : latest),
    data[0].updated_at as string
  );
  const scholarships = data.map(toCatalogueAward);

  return NextResponse.json({ sourceUrl: sources[0].url, fetchedAt, scholarships });
}
```

This drops the route-segment `export const revalidate = 86400` from Task 2's version: that config controlled Next.js's fetch-response cache for the route's own outbound `fetch()` calls, which no longer exist here — the handler now only calls the Supabase client, so the export is meaningless and would be misleading left in place.

- [ ] **Step 2: Build and lint**

```bash
npm run build
npm run lint
```

Expected: both pass clean.

- [ ] **Step 3: Manual verification**

```bash
npm run dev
curl -s http://localhost:3000/api/scholarships | head -c 500
```

Expected: same JSON shape as Task 2/4's verification, same award count as what's `is_active = true` in the table. Confirm the `fetchedAt` value is a real timestamp (not "just now" if the cron hasn't run recently — it should reflect the last cron run's `updated_at`, not the moment of this GET request).

Then load `/scholarships` in a browser and confirm the page renders identically to before this change — same cards, same "N awards loaded from the published catalogue · updated <date>" line, same search/filter/pagination behavior (per `CLAUDE.md`'s existing manual verification checklist, items 4–5).

- [ ] **Step 4: Commit**

```bash
git add app/api/scholarships/route.ts
git commit -m "Read the scholarship catalogue from Supabase instead of live-fetching"
```

---

### Task 6: End-to-end verification and documentation

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: the fully-wired feature from Tasks 1–5.
- Produces: nothing new — this task is verification and documentation only.

- [ ] **Step 1: Add manual verification steps to `CLAUDE.md`'s existing checklist**

In the "Verification before handing off a change" section (after the existing numbered list, before "Do not claim a feature works solely because TypeScript compiles."), add:

```markdown
14. For scholarship-catalogue-scraping changes: trigger `GET /api/cron/scrape-scholarships` manually with the correct `CRON_SECRET` header and confirm the `scholarships` table updates; confirm `/scholarships` still renders correctly; force one source to fail (see Task 4's verification steps in `docs/superpowers/plans/2026-08-18-scholarship-catalogue-persistence.md`) and confirm that source's existing rows stay active while the others update normally.
```

- [ ] **Step 2: Full end-to-end check**

1. Confirm the `scholarships` table (Task 1) is populated (Task 4's manual verification already did this).
2. Save a scholarship as a signed-in test user via `/scholarships`, note its award id.
3. In the Supabase SQL editor, manually run `update scholarships set title = title || ' (test)' where id = '<that awards id>';` — this doesn't change the row's `id` (the primary key stays the slug computed from the *original* title/section, since we're not re-deriving it), so this only proves title edits don't affect lookups. Revert it afterward with the original title.
4. Confirm the deadline-reminders cron (`app/api/cron/deadline-reminders`) still runs without error against the new `/api/scholarships` (it fetches that route internally, unchanged) — trigger it manually with `CRON_SECRET` and check the response.
5. Run `npm run build && npm run lint` one final time from a clean state to confirm the whole feature builds together.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "Document scholarship-scraper verification steps in CLAUDE.md"
```
