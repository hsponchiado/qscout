# Scholarship Source Coverage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pull scholarships from three additional official Queen's registrar pages into QScout's live catalogue, tag each award with its source/audience/application-type, and surface that provenance in the UI.

**Architecture:** `/api/scholarships` currently scrapes one Queen's page with a generic heading-based parser (`clean` + `parseAwards`). This plan turns the single hardcoded `sourceUrl` into an array of source configs (URL + section allowlist + audience/application metadata), fetches them in parallel with `Promise.allSettled` so one bad source doesn't take down the whole catalogue, reuses the existing `parseAwards` unchanged per source, and merges + dedups across sources the same way the existing code already dedups within one page. The client's `CatalogueAward` type and matching/UI code then consume the new per-award fields.

**Tech Stack:** Next.js 15 App Router route handler (`app/api/scholarships/route.ts`), React 19 client component (`app/scholarships/page.tsx`). No new dependencies.

## Global Constraints

- Do not invent scholarship data — every award must come from parsed HTML on the four listed source pages, verbatim in title/details.
- No new npm dependencies.
- No new automated test framework — verification is via `npm run build`, `npm run lint`, `curl` against the running dev server, and manual browser checks (per CLAUDE.md's existing verification convention and an explicit product-owner decision during brainstorming).
- Source #1 (the existing current-students catalogue page) must keep its current behavior exactly — no `sectionAllowlist`, no `audience` tag, so none of the existing 89 awards change visibility or behavior.
- Section allowlist strings must match the cleaned heading text exactly (case-sensitive): `"Named Awards"`, `"Open to All Current Students"`, `"Named Undergraduate Admission Bursaries"`.
- Study stage values are exactly `"current-undergrad"`, `"entering-undergrad"`, `"graduate"` (defined in `app/lib/scholarship-profile.ts`).

---

## File Structure

- Modify: `app/api/scholarships/route.ts` — replace single-source fetch with a 4-source config, parallel fetch, section-allowlist filtering, per-award tagging, cross-source merge/dedup.
- Modify: `app/scholarships/page.tsx` — extend `CatalogueAward` type, add audience filtering to `initiallyLooksEligible`, update `CatalogueCard` to show source/application-type info and link to the real source, show catalogue freshness in the toolbar.

---

### Task 1: Multi-source catalogue API

**Files:**
- Modify: `app/api/scholarships/route.ts` (currently 71 lines, full-file rewrite)

**Interfaces:**
- Produces: `GET /api/scholarships` returns JSON `{ sourceUrl: string, fetchedAt: string, scholarships: TaggedAward[] }` where `TaggedAward` is `{ id: string; section: string; title: string; details: string; sourceUrl: string; sourceLabel: string; applicationRequired: boolean; audience?: "entering-undergrad" }`. Returns HTTP 502 with `{ error: string }` only if every source fails.

- [ ] **Step 1: Replace the file contents**

Replace the entire contents of `app/api/scholarships/route.ts` with:

```ts
import { NextResponse } from "next/server";

export const revalidate = 86400;

type Source = {
  url: string;
  sectionAllowlist?: string[];
  sourceLabel: string;
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};

const sources: Source[] = [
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
    sourceLabel: "Entering students · Admission bursaries",
    applicationRequired: true,
    audience: "entering-undergrad",
  },
];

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

function parseAwards(html: string) {
  const headingPattern = /<h([23])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  const headings = [...html.matchAll(headingPattern)];
  const awards: { id: string; section: string; title: string; details: string }[] = [];
  let section = "Open to all students";

  headings.forEach((heading, index) => {
    const level = heading[1];
    const title = clean(heading[2]);
    if (!title) return;
    if (level === "2") {
      section = title;
      return;
    }
    if (["Related Pages", "Scholarships & Awards"].includes(title)) return;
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

type TaggedAward = ReturnType<typeof parseAwards>[number] & {
  sourceUrl: string;
  sourceLabel: string;
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};

async function fetchSource(source: Source): Promise<TaggedAward[]> {
  const response = await fetch(source.url, { next: { revalidate } });
  if (!response.ok) throw new Error(`Source returned ${response.status}: ${source.url}`);
  const html = await response.text();
  const awards = parseAwards(html);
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

function mergeAwards(groups: TaggedAward[][]) {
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

export async function GET() {
  const results = await Promise.allSettled(sources.map(fetchSource));
  const succeeded = results
    .filter((result): result is PromiseFulfilledResult<TaggedAward[]> => result.status === "fulfilled")
    .map((result) => result.value);

  if (succeeded.length === 0) {
    return NextResponse.json({ error: "Unable to load the scholarship catalogue." }, { status: 502 });
  }

  const scholarships = mergeAwards(succeeded);
  return NextResponse.json({ sourceUrl: sources[0].url, fetchedAt: new Date().toISOString(), scholarships });
}
```

- [ ] **Step 2: Type-check the route**

Run: `npx tsc --noEmit`
Expected: no errors referencing `app/api/scholarships/route.ts`. (Errors in unrelated files that already existed before this change are not your concern; if unsure, run `git stash` and re-run `tsc --noEmit` to compare.)

- [ ] **Step 3: Start the dev server and hit the route**

Run: `npm run dev` in one terminal (leave it running; note the port it prints, usually 3000).
In another terminal, run:

```bash
curl -s http://localhost:3000/api/scholarships | python3 -m json.tool > /tmp/scholarships-response.json
python3 -c "
import json
data = json.load(open('/tmp/scholarships-response.json'))
awards = data['scholarships']
print('total awards:', len(awards))
print('has error key:', 'error' in data)
by_source = {}
for a in awards:
    by_source[a['sourceLabel']] = by_source.get(a['sourceLabel'], 0) + 1
for label, count in by_source.items():
    print(f'{count:4d}  {label}')
sample = next(a for a in awards if a['sourceLabel'] == 'Entering students · Automatic admission awards')
print('sample entering-only award audience:', sample.get('audience'))
print('sample applicationRequired:', sample['applicationRequired'])
existing = next(a for a in awards if a['sourceLabel'] == 'Current students · Scholarships & Awards catalogue')
print('existing-source award has audience key:', 'audience' in existing and existing['audience'] is not None)
"
```

Expected output: `total awards` is roughly 180-200 (was ~89 before this change), `has error key: False`, four `sourceLabel` groups printed with non-zero counts, `sample entering-only award audience: entering-undergrad`, `sample applicationRequired: False`, `existing-source award has audience key: False`.

If `total awards` is far lower than expected (e.g. only the original ~89), one of the three new sources is silently failing — check the terminal running `npm run dev` for a logged error, and re-verify the exact `sectionAllowlist` string against the live page's heading text (Queen's occasionally edits heading wording).

- [ ] **Step 4: Lint**

Run: `npm run lint`
Expected: no new errors in `app/api/scholarships/route.ts`.

- [ ] **Step 5: Commit**

```bash
git add app/api/scholarships/route.ts
git commit -m "$(cat <<'EOF'
Pull scholarships from three more official Queen's pages

Extends the catalogue API from one hardcoded source to a small config
of four official Queen's registrar pages (entrance scholarships,
automatic admission awards, no-application current-student awards),
each tagged with its source, audience, and whether it needs a
separate application. One source failing no longer 502s the whole
catalogue.
EOF
)"
```

---

### Task 2: Client-side type and audience-based eligibility filtering

**Files:**
- Modify: `app/scholarships/page.tsx:36-41` (the `CatalogueAward` type)
- Modify: `app/scholarships/page.tsx:125-132` (the `initiallyLooksEligible` function)

**Interfaces:**
- Consumes: the `TaggedAward` JSON shape produced by Task 1 — every field on `CatalogueAward` below matches a JSON field name from `/api/scholarships`.
- Produces: `CatalogueAward` type with new fields `sourceUrl`, `sourceLabel`, `applicationRequired`, `audience`, used by Task 3's UI changes.

- [ ] **Step 1: Extend the `CatalogueAward` type**

In `app/scholarships/page.tsx`, find:

```ts
type CatalogueAward = {
  id: string;
  section: string;
  title: string;
  details: string;
};
```

Replace with:

```ts
type CatalogueAward = {
  id: string;
  section: string;
  title: string;
  details: string;
  sourceUrl: string;
  sourceLabel: string;
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};
```

- [ ] **Step 2: Add the audience filter to `initiallyLooksEligible`**

Find:

```ts
function initiallyLooksEligible(award: CatalogueAward, context: ScholarshipContext) {
  const text = catalogueText(award);
  if (!programLooksRelevant(text, context.program) || !yearLooksRelevant(text, context.year)) return false;
  if (context.studyStage !== "graduate" && /\bgraduate student|graduate program|graduate degree|master'?s|doctoral\b/.test(text) && !/undergraduate|any year of an undergraduate/.test(text)) return false;
  if (context.studyStage === "graduate" && /\bundergraduate student|undergraduate degree|entering first year of an undergraduate\b/.test(text) && !/graduate/.test(text)) return false;
  if (context.residency === "canadian" && /japanese nationality|citizens of ukraine|ukrainian students/.test(text)) return false;
  return true;
}
```

Replace with:

```ts
function initiallyLooksEligible(award: CatalogueAward, context: ScholarshipContext) {
  const text = catalogueText(award);
  if (!programLooksRelevant(text, context.program) || !yearLooksRelevant(text, context.year)) return false;
  if (award.audience === "entering-undergrad" && context.studyStage !== "entering-undergrad") return false;
  if (context.studyStage !== "graduate" && /\bgraduate student|graduate program|graduate degree|master'?s|doctoral\b/.test(text) && !/undergraduate|any year of an undergraduate/.test(text)) return false;
  if (context.studyStage === "graduate" && /\bundergraduate student|undergraduate degree|entering first year of an undergraduate\b/.test(text) && !/graduate/.test(text)) return false;
  if (context.residency === "canadian" && /japanese nationality|citizens of ukraine|ukrainian students/.test(text)) return false;
  return true;
}
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors. (Task 3 hasn't run yet, so `sourceUrl`/`sourceLabel`/`applicationRequired` are unused on `CatalogueAward` at this point — that's fine, TypeScript doesn't error on unused type fields.)

- [ ] **Step 4: Manually verify audience filtering in the browser**

With `npm run dev` running (from Task 1) and Task 1's changes already deployed to the running server (restart `npm run dev` if you started it before Task 1's file was saved):

1. Open `http://localhost:3000/scholarships` in a browser.
2. Open the browser devtools console and run:
   ```js
   sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify({ studyStage: "current-undergrad" }));
   ```
3. Reload the page. Click the "All routes" tab. Use the search box to search for a title you saw in Task 1's `sample` output under "Entering students · Automatic admission awards" (e.g. search "Indigenous Admission Award" if that was in your sample, or any award name printed under that source group in Step 3 of Task 1). Note: search bypasses the `view` tab filter but not `initiallyLooksEligible` — confirm the card does NOT appear (searching still calls `initiallyLooksEligible` inside `CatalogueCard`/`catalogueEvaluation`, but the card itself is still rendered in the list; the check that matters is that its `evaluation.status` reads `"not-eligible"` and no eligibility questions are offered). Rather than relying on search, use the "Recommended for you" tab instead, which excludes `not-eligible` awards.
4. On "Recommended for you", confirm none of the entrance-only award titles from Task 1's sample output appear.
5. In devtools console, run:
   ```js
   sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify({ studyStage: "entering-undergrad" }));
   ```
6. Reload the page, go to "Recommended for you" again, and confirm at least one entrance-only award title now appears.

Expected: entrance-only awards are absent for `current-undergrad` and present for `entering-undergrad`.

- [ ] **Step 5: Lint**

Run: `npm run lint`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add app/scholarships/page.tsx
git commit -m "$(cat <<'EOF'
Filter entrance-only awards by study stage

Awards tagged audience "entering-undergrad" (the new automatic and
admission-bursary sources) now only show for profiles that selected
"Entering first-year undergraduate". Awards without the tag keep
today's behavior exactly, so the existing catalogue is unaffected.
EOF
)"
```

---

### Task 3: Show source, application type, and freshness in the UI

**Files:**
- Modify: `app/scholarships/page.tsx` (state declarations, the catalogue-fetch `useEffect`, `CatalogueCard`, and the catalogue toolbar JSX)

**Interfaces:**
- Consumes: `CatalogueAward.sourceUrl`, `CatalogueAward.sourceLabel`, `CatalogueAward.applicationRequired` from Task 2; the API's `fetchedAt` field from Task 1.

- [ ] **Step 1: Add a `catalogueFetchedAt` state**

Find this line (in the block of `useState` declarations near the top of `ScholarshipMatchesPage`):

```ts
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
```

Replace with:

```ts
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [catalogueFetchedAt, setCatalogueFetchedAt] = useState<string | null>(null);
```

- [ ] **Step 2: Capture `fetchedAt` from the API response**

Find:

```ts
    fetch("/api/scholarships").then((response) => { if (!response.ok) throw new Error("Catalogue unavailable"); return response.json() as Promise<{ scholarships: CatalogueAward[] }>; }).then((data) => { setCatalogue(data.scholarships); setCatalogueStatus("ready"); }).catch(() => setCatalogueStatus("offline"));
```

Replace with:

```ts
    fetch("/api/scholarships").then((response) => { if (!response.ok) throw new Error("Catalogue unavailable"); return response.json() as Promise<{ scholarships: CatalogueAward[]; fetchedAt: string }>; }).then((data) => { setCatalogue(data.scholarships); setCatalogueFetchedAt(data.fetchedAt); setCatalogueStatus("ready"); }).catch(() => setCatalogueStatus("offline"));
```

- [ ] **Step 3: Show freshness in the toolbar**

Find:

```tsx
      <div className="scholarship-catalogue-toolbar"><div><b>Queen’s current-student catalogue</b><small>{catalogueStatus === "loading" ? "Loading every listed award…" : catalogueStatus === "ready" ? `${catalogue.length} awards loaded from the published catalogue` : "The live catalogue is unavailable; showing the core routes."}</small></div><input aria-label="Search scholarships" placeholder="Search awards" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
```

Replace with:

```tsx
      <div className="scholarship-catalogue-toolbar"><div><b>Queen’s current-student catalogue</b><small>{catalogueStatus === "loading" ? "Loading every listed award…" : catalogueStatus === "ready" ? `${catalogue.length} awards loaded from the published catalogue${catalogueFetchedAt ? ` · updated ${new Date(catalogueFetchedAt).toLocaleDateString()}` : ""}` : "The live catalogue is unavailable; showing the core routes."}</small></div><input aria-label="Search scholarships" placeholder="Search awards" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
```

- [ ] **Step 4: Update `CatalogueCard` to show source and application type, and link to the real source**

Find:

```tsx
function CatalogueCard({ award, context, answers, onAnswer }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const relevance = catalogueRelevance(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const applicationHint = award.details.match(/(?:application|apply|applications|submit|nomination)[^.]{0,180}/i)?.[0] ?? "Application instructions are included in the award details shown below.";
  const requirementSentences = award.details.split(/(?<=[.!?])\s+/).filter(Boolean);

  return <article className={`scholarship-match-card catalogue-award ${evaluation.status}`}>
    <div className="scholarship-match-card-top"><div><span className="scholarship-page-label">{award.section}</span><h3>{award.title}</h3><p>{requirementSentences.slice(0, 2).join(" ")}</p></div><span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span></div>
    <div className="scholarship-match-meta"><span><b>Profile fit:</b> {relevance >= 8 ? "High" : relevance >= 4 ? "Good" : "Broad match"}</span><span><b>Application clue:</b> {applicationHint}</span></div>
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={officialScholarshipsUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
    {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className="scholarship-eligibility-link" href={eligibilityHref({ kind: "catalogue", id: award.id, label: award.section, title: award.title, summary: requirementSentences.slice(0, 2).join(" "), value: "See award details", application: applicationHint, requirements: requirementSentences, questions: eligibilityQuestions })}>Open eligibility check</Link>}
    <details className="scholarship-details"><summary>Show all requirements in QScout <ChevronDown size={15} /></summary><p className="catalogue-full-details">{award.details}</p></details>
  </article>;
}
```

Replace with:

```tsx
function CatalogueCard({ award, context, answers, onAnswer }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const relevance = catalogueRelevance(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const applicationHint = award.applicationRequired
    ? award.details.match(/(?:application|apply|applications|submit|nomination)[^.]{0,180}/i)?.[0] ?? "Application instructions are included in the award details shown below."
    : "This is an automatic award — Queen's considers you without a separate application.";
  const requirementSentences = award.details.split(/(?<=[.!?])\s+/).filter(Boolean);

  return <article className={`scholarship-match-card catalogue-award ${evaluation.status}`}>
    <div className="scholarship-match-card-top"><div><span className="scholarship-page-label">{award.section}</span><h3>{award.title}</h3><p>{requirementSentences.slice(0, 2).join(" ")}</p></div><span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span></div>
    <div className="scholarship-match-meta"><span><b>Profile fit:</b> {relevance >= 8 ? "High" : relevance >= 4 ? "Good" : "Broad match"}</span><span><b>Application clue:</b> {applicationHint}</span><span><b>Source:</b> {award.sourceLabel}</span></div>
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={award.sourceUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
    {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className="scholarship-eligibility-link" href={eligibilityHref({ kind: "catalogue", id: award.id, label: award.section, title: award.title, summary: requirementSentences.slice(0, 2).join(" "), value: "See award details", application: applicationHint, requirements: requirementSentences, questions: eligibilityQuestions })}>Open eligibility check</Link>}
    <details className="scholarship-details"><summary>Show all requirements in QScout <ChevronDown size={15} /></summary><p className="catalogue-full-details">{award.details}</p></details>
  </article>;
}
```

Note: `officialScholarshipsUrl` (the module-level constant) stays in the file — the six static flagship scholarship cards (`ScholarshipCard`) still use it and are unaffected.

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Manually verify in the browser**

With `npm run dev` running and all three tasks' changes deployed:

1. Open `http://localhost:3000/scholarships`.
2. In devtools console: `sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify({ studyStage: "entering-undergrad" }));` then reload.
3. In the toolbar just above the award list, confirm the small status text includes "· updated" followed by today's date.
4. Find a card whose "Source" meta line reads "Entering students · Automatic admission awards" (search for one of the titles printed in Task 1 Step 3's sample output, or browse "All routes"). Confirm its "Application clue" text reads "This is an automatic award — Queen's considers you without a separate application."
5. Find a card whose "Source" meta line reads "Current students · Scholarships & Awards catalogue" (one of the original 89 — e.g. search "Dance Club Award"). Confirm it still shows a real application-hint sentence extracted from its details (not the fixed automatic-award sentence).
6. If any card in view has status "Strong match", click "View official Queen's scholarship page" and confirm it opens the award's actual source page (matches the URL implied by its "Source" label), not always the same current-students URL.

- [ ] **Step 7: Lint and build**

Run: `npm run lint`
Expected: no new errors.

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 8: Commit**

```bash
git add app/scholarships/page.tsx
git commit -m "$(cat <<'EOF'
Show award source, application type, and catalogue freshness

Catalogue cards now display which official Queen's page an award
came from, replace the regex-guessed application hint with a fixed
sentence for automatic (no-application) awards, and link matched
cards to their real source page instead of one shared URL. The
toolbar shows when the catalogue was last fetched.
EOF
)"
```

---

## Self-Review Notes

- **Spec coverage:** Data layer changes → Task 1. Matching changes (audience filter) → Task 2. UI changes (source label, automatic sentence, source link, freshness) → Task 3. Error handling (partial-failure tolerance) → Task 1 Step 1 (`Promise.allSettled` + `succeeded.length === 0` check). Testing/verification → each task's Steps 3-4ish, matching the spec's manual checklist items one-for-one.
- **Placeholder scan:** no TBDs; every step has literal code or literal shell commands.
- **Type consistency:** `TaggedAward` (Task 1) fields (`sourceUrl`, `sourceLabel`, `applicationRequired`, `audience`) match `CatalogueAward`'s new fields (Task 2) exactly, which match what `CatalogueCard` reads (Task 3) exactly.
