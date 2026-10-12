// Run with: npx tsx scripts/check-teaser-cards.mts (plain "node" can't resolve teaser-cards.ts's extensionless import of ./catalogue-matching)
import { buildTeaserCards, pickRandomTeaserCards } from "../app/lib/teaser-cards.ts";
import type { ScholarshipDefinition } from "../app/lib/scholarships-data.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

function staticAward(overrides: Partial<ScholarshipDefinition> = {}): ScholarshipDefinition {
  return {
    id: "test-static",
    title: "Test Static Award",
    label: "Test",
    summary: "A test summary.",
    value: "$1,000",
    application: "Automatic",
    requirements: [],
    questions: [],
    evaluate: () => ({ status: "match", reason: "test" }),
    ...overrides,
  };
}

function liveAward(overrides: Partial<CatalogueAward> = {}): CatalogueAward {
  return {
    id: "test-live",
    section: "Test Section",
    title: "Test Live Award",
    details: "This award requires a minimum GPA. Applications are due in March.",
    sourceUrl: "https://example.com",
    sourceLabel: "Test source",
    applicationRequired: true,
    ...overrides,
  };
}

// buildTeaserCards
const staticCards = buildTeaserCards([staticAward()], []);
check(
  "static award keeps its title, summary, and value",
  staticCards[0].title === "Test Static Award" && staticCards[0].blurb === "A test summary." && staticCards[0].value === "$1,000"
);

const liveCards = buildTeaserCards([], [liveAward()]);
check("live award has no value field", liveCards[0].value === undefined);
check(
  "live award blurb is the first published sentence, not the whole details block",
  liveCards[0].blurb === "This award requires a minimum GPA."
);

check("live award shows a deadline label", typeof liveCards[0].deadline === "string" && liveCards[0].deadline.length > 0);
check("live award shows an application type", liveCards[0].applicationType.length > 0);
check("live award keeps remaining text as about", liveCards[0].about === "Applications are due in March.");
check("static award has deadline and application type", staticCards[0].deadline.length > 0 && staticCards[0].applicationType.length > 0);
const moneyCard = buildTeaserCards([], [liveAward({ details: "Recipients receive an award valued at $2,500. Established by the Smith family." })])[0];
check("live award value comes from the published amount", moneyCard.value === "$2,500");
check("unconfirmed live deadline says so", moneyCard.deadline === "Date unconfirmed");

const combined = buildTeaserCards([staticAward()], [liveAward()]);
check("combined pool includes both the static and live award", combined.length === 2);

// pickRandomTeaserCards
const pool = [
  buildTeaserCards([staticAward({ id: "a", title: "A" })], [])[0],
  buildTeaserCards([staticAward({ id: "b", title: "B" })], [])[0],
  buildTeaserCards([staticAward({ id: "c", title: "C" })], [])[0],
];

const pickedFewer = pickRandomTeaserCards(pool, 2);
check("picking fewer than the pool size returns exactly that many cards", pickedFewer.length === 2);
check(
  "picked cards are unique (no duplicates)",
  new Set(pickedFewer.map((card) => card.title)).size === pickedFewer.length
);

const pickedMore = pickRandomTeaserCards(pool, 10);
check("picking more than the pool size returns the whole pool, no padding", pickedMore.length === pool.length);

const pickedFromEmpty = pickRandomTeaserCards([], 5);
check("picking from an empty pool returns an empty array", pickedFromEmpty.length === 0);

const rangeCard = buildTeaserCards([], [liveAward({ details: "Awards ranging from $1,000 to $3,500 are available." })])[0];
check("live award range is shown verbatim, not as its upper bound", rangeCard.value === "$1,000 to $3,500");

if (failures > 0) {
  console.error(`${failures} check(s) failed.`);
  process.exit(1);
} else {
  console.log("All checks passed.");
}
