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
