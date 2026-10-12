// Run with: npx tsx scripts/check-home-actions.mts — plain `node` cannot resolve the
// extensionless "./deadline" import this module chain uses (same reason as the sibling
// scripts/check-teaser-cards.mts).
import {
  deadlineRows,
  quickWinRows,
  newMatchRows,
  subheadCount,
  rankHomeAwards,
  pickOfTheDay,
  recommendedAwards,
  matchReasons,
  questionQueue,
  answerOutcome,
  formatDeadlineChip,
  type HomeAward,
} from "../app/lib/home-actions.ts";
import { emptyContext, type CatalogueAward } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { console.error(`FAIL: ${name}`); failures += 1; }
}

const today = new Date("2026-09-18T12:00:00Z");

// --- deadlineRows ---

// Only awards whose deadline text resolves to a real date appear, nearest first.
const rows = deadlineRows([
  { key: "catalogue:a", title: "Hooey Award", deadlineText: "1 February", href: "/x" },
  { key: "catalogue:b", title: "Minkler Award", deadlineText: "1 October", href: "/y" },
  { key: "catalogue:c", title: "Vague Award", deadlineText: "check the department", href: "/z" },
], today);
check("drops awards whose deadline does not resolve", rows.length === 2);
check("sorts nearest first", rows[0].title === "Minkler Award");

// A countdown is appended only under 30 days.
check("near deadline gets a countdown", /\d+ days/.test(rows[0].detail));
check("far deadline gets no countdown", !/\d+ days/.test(rows[1].detail));

// A hand-verified date (General Bursary) is used as-is even though its label doesn't parse.
const verifiedRow = deadlineRows([{ key: "static:general-bursary", title: "General Bursary", deadlineText: "Oct 31 · 2026–27 cycle", date: new Date(2026, 9, 31), href: "/g" }], today);
check("a verified date with an unparseable label still appears", verifiedRow.length === 1 && verifiedRow[0].date.getMonth() === 9 && verifiedRow[0].date.getDate() === 31);

// A deadline landing today or tomorrow is worded, not counted in days.
const soon = deadlineRows([
  { key: "catalogue:t", title: "Today Award", deadlineText: "18 September", href: "/t" },
  { key: "catalogue:u", title: "Tomorrow Award", deadlineText: "19 September", href: "/u" },
], today);
check("a deadline today says today", soon[0].detail.endsWith("· today"));
check("a deadline tomorrow says 1 day", soon[1].detail.endsWith("· 1 day"));

// Uncapped: the page slices to MAX_ROWS and needs the real total for its count.
const many = deadlineRows(Array.from({ length: 9 }, (_, i) => ({
  key: `catalogue:${i}`, title: `Award ${i}`, deadlineText: "1 October", href: "/a",
})), today);
check("returns every resolved row, uncapped", many.length === 9);

// --- quickWinRows ---

const quickWins = quickWinRows([
  { key: "catalogue:d", title: "Dance Club Award", unresolvedCount: 1, href: "/d" },
  { key: "catalogue:e", title: "Lorimer Memorial", unresolvedCount: 2, href: "/e" },
]);
check("singular condition wording", quickWins[0].detail === "1 condition left");
check("plural condition wording", quickWins[1].detail === "2 conditions left");

const manyWins = quickWinRows(Array.from({ length: 8 }, (_, i) => ({
  key: `catalogue:${i}`, title: `Award ${i}`, unresolvedCount: 1, href: "/a",
})));
check("quickWinRows caps at five rows", manyWins.length === 5);

// --- newMatchRows ---

// seenKeys undefined or empty is the silent seed — the migration's safety behaviour.
const seedUndefined = newMatchRows(["catalogue:a"], undefined, { "catalogue:a": "A" });
check("undefined seenKeys seeds silently", seedUndefined.rows.length === 0 && seedUndefined.seedOnly === true);
const seedEmpty = newMatchRows(["catalogue:a"], [], { "catalogue:a": "A" });
check("empty seenKeys seeds silently", seedEmpty.rows.length === 0 && seedEmpty.seedOnly === true);

const diffed = newMatchRows(
  ["catalogue:a", "catalogue:b", "static:c"],
  ["catalogue:a"],
  { "catalogue:b": "New Match B", "static:c": "New Match C" }
);
check("returns keys present now but absent from seenKeys", diffed.rows.length === 2 && diffed.seedOnly === false);
check("skips a key missing from titles", newMatchRows(["catalogue:z"], ["catalogue:a"], {}).rows.length === 0);

const manyNew = newMatchRows(
  Array.from({ length: 9 }, (_, i) => `catalogue:${i}`),
  [],
  Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`catalogue:${i}`, `Award ${i}`]))
);
// seenKeys is empty here, so this actually exercises the seed path, not the cap — cap is
// checked separately below with a non-empty seenKeys so the diff path actually runs.
const manyNewNonSeed = newMatchRows(
  Array.from({ length: 9 }, (_, i) => `catalogue:${i}`),
  ["already-seen"],
  Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`catalogue:${i}`, `Award ${i}`]))
);
check("newMatchRows caps at five rows", manyNewNonSeed.rows.length === 5);
check("seed path ignores the cap question entirely", manyNew.seedOnly === true);

// --- subheadCount ---

check("counts non-empty blocks, not rows", subheadCount([5, 0, 17]) === 2);
check("all empty is zero", subheadCount([0, 0, 0]) === 0);

// --- deadlineRows: daysLeft + tag pass-through ---

const taggedRows = deadlineRows([
  { key: "catalogue:tag", title: "Tagged Award", deadlineText: "1 October", href: "/x", tag: "priority" },
], today);
check("deadlineRows returns daysLeft", typeof taggedRows[0].daysLeft === "number" && taggedRows[0].daysLeft > 0);
check("deadlineRows passes tag through", taggedRows[0].tag === "priority");

// --- rankHomeAwards ---

function homeAward(overrides: Partial<HomeAward>): HomeAward {
  return {
    key: "catalogue:x", kind: "catalogue", id: "x", title: "X", section: "Section",
    value: null, status: "match", relevance: 0, reasons: [], evidence: null,
    unresolved: 0, href: "/x", sourceUrl: null, ...overrides,
  };
}

const ranked = rankHomeAwards([
  homeAward({ key: "a", title: "Zebra Award", status: "review", relevance: 10 }),
  homeAward({ key: "b", title: "Aardvark Award", status: "match", relevance: 1 }),
  homeAward({ key: "c", title: "Middle Award", status: "match", relevance: 5 }),
  homeAward({ key: "d", title: "Dropped Award", status: "not-eligible", relevance: 99 }),
  homeAward({ key: "e", title: "Tied Award A", status: "match", relevance: 1 }),
]);
check("drops not-eligible", ranked.every((a) => a.key !== "d") && ranked.length === 4);
check("match sorts before review", ranked[0].status === "match" && ranked[ranked.length - 1].status === "review");
check("within status, relevance descending", ranked[0].key === "c");
check("relevance tie breaks by title", ranked[1].key === "b" && ranked[2].key === "e");

// --- pickOfTheDay ---

const day1 = new Date(2026, 8, 18, 12, 0, 0);
const day2 = new Date(2026, 8, 19, 12, 0, 0);
const matches5 = Array.from({ length: 5 }, (_, i) => homeAward({ key: `m${i}`, title: `Match ${i}`, status: "match", relevance: 5 - i }));
const rankedMatches = rankHomeAwards(matches5);
const pick1 = pickOfTheDay(rankedMatches, day1);
const pick1Again = pickOfTheDay(rankedMatches, day1);
const pick2 = pickOfTheDay(rankedMatches, day2);
check("pickOfTheDay is stable for the same date", pick1?.key === pick1Again?.key);
check("pickOfTheDay advances the next day", pick1?.key !== pick2?.key);
check("pickOfTheDay is null with no matches", pickOfTheDay(rankHomeAwards([homeAward({ key: "r", status: "review" })]), day1) === null);
const sixMatches = rankHomeAwards(Array.from({ length: 6 }, (_, i) => homeAward({ key: `n${i}`, title: `Match ${i}`, status: "match", relevance: 10 - i })));
const firstFiveKeys = sixMatches.slice(0, 5).map((a) => a.key);
check("pickOfTheDay only considers the first five matches", firstFiveKeys.includes(pickOfTheDay(sixMatches, day1)?.key ?? ""));

// --- recommendedAwards ---

const recBase = rankHomeAwards(Array.from({ length: 5 }, (_, i) => homeAward({ key: `rec${i}`, title: `Rec ${i}`, status: "match", relevance: 5 - i })));
const rec = recommendedAwards(recBase, "rec0");
check("recommendedAwards excludes the pick", rec.every((a) => a.key !== "rec0"));
check("recommendedAwards caps at 3", rec.length === 3);

// --- matchReasons ---

const reasons = matchReasons([
  { signal: "program", label: "", status: "met", evidence: "" },
  { signal: "year", label: "", status: "flagged", evidence: "" },
  { signal: "mystery", label: "", status: "met", evidence: "" },
  { signal: "residency", label: "", status: "met", evidence: "" },
]);
check("matchReasons maps only met items in order", reasons.length === 2 && reasons[0] === "Your program fits the field described" && reasons[1] === "The citizenship or residency condition fits");

// --- questionQueue ---

function fixtureAward(id: string, details: string): CatalogueAward {
  return { id, section: "Section", title: `Award ${id}`, details, sourceUrl: "https://example.com", sourceLabel: "Queen's", applicationRequired: false };
}

const oneUnmet = fixtureAward("one", "Applicants must demonstrate the leadership described in this paragraph.");
const noSignals = fixtureAward("none", "This is a general award with no specific published criteria.");
const queue = questionQueue([oneUnmet, noSignals], emptyContext, {});
check("questionQueue emits a card only for the single-unmet award", queue.length === 1);
check("questionQueue's card targets the impact question", queue[0]?.questionId.endsWith("-impact") === true);

// --- answerOutcome ---

check("newly a match", answerOutcome("review", "match", 0).text === "Now a strong match." && answerOutcome("review", "match", 0).tone === "match");
check("now not-eligible", answerOutcome("review", "not-eligible", 0).text === "This one doesn’t look like a fit, so it’s off your list." && answerOutcome("review", "not-eligible", 0).tone === "not-eligible");
check("still a match", answerOutcome("match", "match", 0).text === "Still a strong match." && answerOutcome("match", "match", 0).tone === "match");
check("still review, zero remaining", answerOutcome("review", "review", 0).text === "Still needs review — its full description needs a manual look.");
check("still review, one remaining", answerOutcome("review", "review", 1).text === "Still needs review — 1 condition left on its eligibility check.");
check("still review, many remaining", answerOutcome("review", "review", 3).text === "Still needs review — 3 conditions left on its eligibility check." && answerOutcome("review", "review", 3).tone === "review");

// --- formatDeadlineChip ---

const chip = formatDeadlineChip(new Date(2026, 8, 28));
check("formatDeadlineChip formats month and day", chip.month === "SEP" && chip.day === "28");

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
