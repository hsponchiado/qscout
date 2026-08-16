# Funding Amount Matching Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the "Preferred award size" scoring signal in `catalogueRelevance` so all three non-"any" buckets (Under $1,000 / $1,000 to $5,000 / More than $5,000) correctly boost an award's score when the award's own published text contains a dollar figure in that bucket — replacing a regex that never matched anything against the real 154-award catalogue.

**Architecture:** Two small private helper functions added to `app/lib/catalogue-matching.ts` — `extractAwardAmount` (finds the first `$`-prefixed number in an award's text) and `amountBucket` (buckets that number into one of the three UI-facing ranges) — plus one corrected scoring line inside the existing `catalogueRelevance` function. A self-check script exercises the fix through the public `catalogueRelevance` function, matching the project's existing `.mts` self-check convention.

**Tech Stack:** TypeScript, Node's native `.mts` execution (`node scripts/check-funding-amount-matching.mts` — confirmed to work directly, no `npx tsx` needed, since `catalogue-matching.ts`'s only import, `import type { ... } from "./scholarships-data"`, is type-only and erased at compile time rather than resolved at runtime).

## Global Constraints

- Scope is `app/lib/catalogue-matching.ts` only. Do not touch `app/lib/scholarships-data.ts` (the static "featured" awards) — explicit user decision to leave that matching path alone — spec, "Out of scope".
- Do not touch the "Funding routes" (`opportunityTypes`) or "Application effort" (`applicationEffort`) scoring lines, which have similar partial-no-op issues — explicit user decision to leave those as-is — spec, "Out of scope".
- No UI changes. The four "Preferred award size" options and their labels in `app/lib/scholarship-profile.ts`, `app/components/Onboarding.tsx`, and `app/settings/page.tsx` are all unchanged — spec, "Out of scope".
- Never invent a dollar value that isn't published in an award's own text. `extractAwardAmount` only ever reads a real `$`-prefixed figure already present in the award's `details`/`title`/`section` text — spec, "Problem".
- No penalty for an award with no published amount, regardless of which bucket is selected — only ever a `+2` boost on a real match, matching how every other signal in `catalogueRelevance` already treats missing evidence — spec, "Design".
- Boundary handling: strictly under 1000 is `"under-1000"`, 1000 through 5000 inclusive is `"1000-5000"`, anything above 5000 is `"over-5000"` — spec, "Design".
- Remove the dead `"major award"|"full tuition"` phrase fallback entirely (0/154 live awards matched it) — spec, "Problem".

---

### Task 1: Fix funding-amount matching and add its self-check

**Files:**
- Modify: `app/lib/catalogue-matching.ts`
- Create: `scripts/check-funding-amount-matching.mts`

**Interfaces:**
- Consumes: the existing `CatalogueAward` and `ScholarshipContext` types and the existing `catalogueText(award)` helper, all already defined in `app/lib/catalogue-matching.ts` — no changes to any of them.
- Produces: two new module-private functions, not exported (matching the existing `programLooksRelevant`/`yearLooksRelevant` pattern in this same file) — `extractAwardAmount(text: string): number | null` and `amountBucket(amount: number): "under-1000" | "1000-5000" | "over-5000"`. Nothing outside this file consumes them directly; the self-check exercises them indirectly through the already-exported `catalogueRelevance(award, context)`.

- [ ] **Step 1: Add the two helper functions**

In `app/lib/catalogue-matching.ts`, find this block (the `profileTokens` helper, directly before `catalogueRelevance`):

```ts
function profileTokens(values: string[]) {
  return values.flatMap((value) => value.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 3));
}

export function catalogueRelevance(award: CatalogueAward, context: ScholarshipContext) {
```

Change it to:

```ts
function profileTokens(values: string[]) {
  return values.flatMap((value) => value.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 3));
}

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

export function catalogueRelevance(award: CatalogueAward, context: ScholarshipContext) {
```

- [ ] **Step 2: Replace the broken scoring line**

In the same file, inside `catalogueRelevance`, find this line:

```ts
  if (context.fundingAmount === "over-5000" && /\$?(?:[5-9],?\d{3}|\d{2,3},\d{3})|major award|full tuition/.test(text)) score += 2;
```

Change it to:

```ts
  if (context.fundingAmount && context.fundingAmount !== "any") {
    const amount = extractAwardAmount(text);
    if (amount !== null && amountBucket(amount) === context.fundingAmount) score += 2;
  }
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`

- [ ] **Step 4: Write the self-check script**

Create `scripts/check-funding-amount-matching.mts`:

```ts
import { catalogueRelevance, emptyContext, type CatalogueAward, type ScholarshipContext } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

function award(details: string): CatalogueAward {
  return {
    id: "test-award",
    section: "Test Section",
    title: "Test Award",
    details,
    sourceUrl: "https://example.com",
    sourceLabel: "Test source",
    applicationRequired: true,
  };
}

function context(fundingAmount: string): ScholarshipContext {
  return { ...emptyContext, fundingAmount };
}

// $1000 is the boundary case: it belongs to the "1000-5000" bucket, not "under-1000".
const oneThousandAward = award("The recipient will receive $1000 to support their studies.");
const scoreUnder1000 = catalogueRelevance(oneThousandAward, context("under-1000"));
const score1000to5000 = catalogueRelevance(oneThousandAward, context("1000-5000"));
const scoreOver5000 = catalogueRelevance(oneThousandAward, context("over-5000"));
check(
  "$1000 award: '1000-5000' bucket scores higher than 'under-1000' and 'over-5000'",
  score1000to5000 > scoreUnder1000 && score1000to5000 > scoreOver5000
);

// $15,000 (comma format, matching the static catalogue's real formatting) belongs to "over-5000".
const fifteenThousandAward = award("This award is valued at $15,000 for one academic year.");
const bigScoreUnder1000 = catalogueRelevance(fifteenThousandAward, context("under-1000"));
const bigScore1000to5000 = catalogueRelevance(fifteenThousandAward, context("1000-5000"));
const bigScoreOver5000 = catalogueRelevance(fifteenThousandAward, context("over-5000"));
check(
  "$15,000 award: 'over-5000' bucket scores higher than the other two buckets",
  bigScoreOver5000 > bigScoreUnder1000 && bigScoreOver5000 > bigScore1000to5000
);

// $500 belongs to "under-1000".
const fiveHundredAward = award("A one-time award of $500 is provided to the recipient.");
const smallScoreUnder1000 = catalogueRelevance(fiveHundredAward, context("under-1000"));
const smallScore1000to5000 = catalogueRelevance(fiveHundredAward, context("1000-5000"));
const smallScoreOver5000 = catalogueRelevance(fiveHundredAward, context("over-5000"));
check(
  "$500 award: 'under-1000' bucket scores higher than the other two buckets",
  smallScoreUnder1000 > smallScore1000to5000 && smallScoreUnder1000 > smallScoreOver5000
);

// An award with no dollar amount at all gets no boost, regardless of which bucket is selected.
const noAmountAward = award("Awarded on the basis of academic merit and community leadership.");
const noAmountScoreUnder1000 = catalogueRelevance(noAmountAward, context("under-1000"));
const noAmountScore1000to5000 = catalogueRelevance(noAmountAward, context("1000-5000"));
const noAmountScoreOver5000 = catalogueRelevance(noAmountAward, context("over-5000"));
check(
  "No-amount award: all three buckets score identically (no boost without evidence)",
  noAmountScoreUnder1000 === noAmountScore1000to5000 && noAmountScore1000to5000 === noAmountScoreOver5000
);

// "any" never adds the boost, even when the award has a matching amount.
const anyScore = catalogueRelevance(oneThousandAward, context("any"));
check(
  "'any' bucket never boosts, even when the award has a matching $1000 amount",
  anyScore < score1000to5000
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 5: Run the self-check**

Run: `node scripts/check-funding-amount-matching.mts`
Expected: all five `PASS:` lines printed, then `All checks passed.`, exit code 0.

- [ ] **Step 6: Build**

Run: `npm run build`
Expected: build succeeds with no new errors or warnings beyond what's already on `main`.

- [ ] **Step 7: Manually verify against the live catalogue**

Run this one-off check (not part of the repo, just a terminal verification) to confirm the fix behaves as expected against real data:

```bash
node -e '
fetch("https://qscout.sponch.dev/api/scholarships").then(async (res) => {
  const data = await res.json();
  const { catalogueRelevance, emptyContext } = await import("./app/lib/catalogue-matching.ts");
  for (const bucket of ["under-1000", "1000-5000", "over-5000"]) {
    const context = { ...emptyContext, fundingAmount: bucket };
    const boosted = data.scholarships.filter((a) => {
      const base = catalogueRelevance(a, { ...emptyContext, fundingAmount: "any" });
      return catalogueRelevance(a, context) > base;
    });
    console.log(bucket, "boosts:", boosted.map((a) => a.title));
  }
});
'
```

Expected: the `"1000-5000"` bucket boosts exactly the Vice Principal Research Undergraduate Prize (the one award with real `$1000` data in the live catalogue as of this plan's writing); the other two buckets boost nothing. This is the expected, honest result given today's published data — not a bug. If the live catalogue has changed since this plan was written and a different award now qualifies, that's fine too, as long as the boosted awards are ones that genuinely publish a dollar figure in the selected range.

- [ ] **Step 8: Commit**

```bash
git add app/lib/catalogue-matching.ts scripts/check-funding-amount-matching.mts
git commit -m "Fix Preferred award size matching to cover all three buckets"
```

---

## Verification

1. `npx tsc --noEmit -p .` and `npm run build` — checked in Task 1, Steps 3 and 6.
2. `node scripts/check-funding-amount-matching.mts` — checked in Task 1, Step 5; this is the real correctness check for the pure scoring logic.
3. The live-catalogue manual check in Task 1, Step 7 — confirms the fix behaves correctly against real Queen's data, not just synthetic test cases.
4. Confirm `git diff --check` is clean before committing.
