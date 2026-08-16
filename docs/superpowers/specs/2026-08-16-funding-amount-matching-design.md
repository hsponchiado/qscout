# Preferred award size matching design

## Problem

Onboarding step 4 and Settings both ask "Preferred award size" with four options — Any amount, Under $1,000, $1,000 to $5,000, More than $5,000 — implying QScout uses this to rank scholarships. In reality, only one branch in `app/lib/catalogue-matching.ts`'s `catalogueRelevance` scoring function ever reads this answer:

```ts
if (context.fundingAmount === "over-5000" && /\$?(?:[5-9],?\d{3}|\d{2,3},\d{3})|major award|full tuition/.test(text)) score += 2;
```

Selecting "Any amount," "Under $1,000," or "$1,000 to $5,000" changes nothing — there is no code path for them at all.

Worse, even the one implemented branch is dead in practice. Checked against the live 154-award catalogue (`/api/scholarships`) and the raw Queen's source page directly (not just QScout's parser):

- Only **1 of 154** live awards mentions a dollar amount anywhere in its text at all (the Vice Principal Research Undergraduate Prize: `"...will award $1000 each to the recipients..."`).
- The existing `"over-5000"` regex matches **0 of 154** awards — it has never fired against real data.
- The raw Queen's HTML page itself contains exactly one `$` character total. This is not a parser gap QScout's scraper introduced; Queen's simply does not publish dollar amounts for almost any award on this page.
- The `"major award"|"full tuition"` phrase fallback also matches **0 of 154** awards — dead weight with no observed benefit.

So the fix here is narrower than "make the amount matching work correctly": it's "replace a broken, evidence-free regex with a correct one," fully aware that today it will only ever affect a small number of awards until Queen's publishes more amounts. That's an explicit, accepted tradeoff (per this project's "never invent a dollar value that isn't published" principle) rather than a shortcoming of this fix.

## Scope

**In scope:**
- Fix `catalogueRelevance` in `app/lib/catalogue-matching.ts` so all three non-"any" `fundingAmount` values (`"under-1000"`, `"1000-5000"`, `"over-5000"`) correctly boost an award's score when — and only when — the award's own text actually publishes a dollar figure that falls in the selected bucket.
- Remove the dead `"major award"|"full tuition"` phrase-matching fallback (0/154 matches, no observed benefit).
- A small assert-based self-check covering the new bucketing behavior, per the project's existing `.mts` convention.

**Out of scope:**
- The static "featured" awards (`app/lib/scholarships-data.ts`) — explicit user decision. These use a separate matching path with their own hand-written `value` field (e.g. `"$15,000 for one academic year"` on the OGS award); wiring `fundingAmount` into that path is a distinct piece of work this spec does not cover.
- "Funding routes" and "Application effort," which have similar partial-no-op branches — explicit user decision to leave these as-is for now.
- Any change to how Queen's publishes award amounts, or any attempt to look up amounts from a source other than the award's own published text. QScout never invents a dollar value that isn't published.
- Any UI change. The four "Preferred award size" options, their labels, and where they appear in onboarding/Settings are all unchanged — only the matching logic behind them changes.

## Design

### Two new private helpers in `app/lib/catalogue-matching.ts`

Placed alongside the file's existing private helpers (`programLooksRelevant`, `yearLooksRelevant`), which follow the same "small, single-purpose, module-private" shape:

```ts
function extractAwardAmount(text: string): number | null {
  const match = text.match(/\$\s?([\d,]+)/);
  if (!match) return null;
  return Number(match[1].replace(/,/g, ""));
}

function amountBucket(amount: number): "under-1000" | "1000-5000" | "over-5000" {
  if (amount < 1000) return "under-1000";
  if (amount <= 5000) return "1000-5000";
  return "over-5000";
}
```

`extractAwardAmount` looks for the first `$`-prefixed number in the award's already-lowercased `text` (the same `catalogueText(award)` string every other signal in `catalogueRelevance` already searches), handling both the comma-separated format seen in the static catalogue's `"$15,000"` and the plain format seen in the one live example, `"$1000"`. It deliberately requires a literal `$` — unlike the old regex's optional `\$?`, which is what let it drift toward matching bare numbers that were never really amounts. Only the first match is used; there's no evidence in the current catalogue of an award publishing multiple dollar figures with different meanings, so taking the first is the simplest correct behavior for observed data.

`amountBucket` is pure bucketing logic with boundaries matching the exact wording of the three real UI labels: strictly under 1000 is "Under $1,000," 1000 through 5000 inclusive is "$1,000 to $5,000," and anything above 5000 is "More than $5,000."

### Updated scoring line

Replaces the single existing `fundingAmount` line in `catalogueRelevance`:

```ts
if (context.fundingAmount && context.fundingAmount !== "any") {
  const amount = extractAwardAmount(text);
  if (amount !== null && amountBucket(amount) === context.fundingAmount) score += 2;
}
```

Same `+2` weight as the code it replaces, consistent with this function's other single-signal boosts (`academicStanding` strong match is `+2`, `applicationEffort === "essay"` is `+2`). "Any amount" and any award with no published `$` figure both correctly produce no boost — never a penalty, matching how every other signal in this function already treats missing evidence (e.g. `financialNeed`, `academicStanding`, `applicationEffort` only ever add to the score, never subtract, when their evidence is absent).

## Testing / verification

A small assert-based self-check at `scripts/check-funding-amount-matching.mts`, following the project's existing `.mts` convention (see `scripts/check-deadline-extraction.mts`), exercising `catalogueRelevance` directly with synthetic `CatalogueAward`/`ScholarshipContext` values rather than the private helpers directly — this tests the same public contract a real caller uses:

- An award whose text contains `"$1000"` scores higher when `fundingAmount: "1000-5000"` than when `fundingAmount: "under-1000"` or `"over-5000"` (boundary case: exactly 1000 belongs to the 1000-5000 bucket, not under-1000).
- An award whose text contains `"$15,000"` (comma format) scores higher when `fundingAmount: "over-5000"` than for the other two buckets.
- An award whose text contains `"$500"` scores higher when `fundingAmount: "under-1000"` than for the other two buckets.
- An award with no `$` mention anywhere in its text gets no boost from `fundingAmount`, regardless of which bucket is selected.
- `fundingAmount: "any"` never adds the boost, regardless of the award's text.

Manual verification against the live catalogue: fetch `/api/scholarships`, run the updated scoring logic over all 154 awards for each of the three non-"any" buckets, and confirm the Vice Principal Research Undergraduate Prize (the one award with real data) is the only award boosted by the `"1000-5000"` bucket, with the other two buckets producing zero boosts across the whole catalogue — an honest, expected result given today's published data, not a regression.
