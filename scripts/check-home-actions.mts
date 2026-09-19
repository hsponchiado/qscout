// Run with: node scripts/check-home-actions.mts (falls back to npx tsx if the import chain
// doesn't resolve — see sibling scripts/check-teaser-cards.mts for why that can happen).
import {
  deadlineRows,
  quickWinRows,
  newMatchRows,
  profileGaps,
  profileCompleteness,
  subheadCount,
} from "../app/lib/home-actions.ts";
import type { ChecklistItem } from "../app/lib/catalogue-matching.ts";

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

// At most five rows.
const many = deadlineRows(Array.from({ length: 9 }, (_, i) => ({
  key: `catalogue:${i}`, title: `Award ${i}`, deadlineText: "1 October", href: "/a",
})), today);
check("caps at five rows", many.length === 5);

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

// --- profileGaps ---

function checklistItem(signal: string, status: ChecklistItem["status"]): ChecklistItem {
  return { signal, label: signal, status, evidence: "evidence" };
}

const gaps = profileGaps(
  [
    [checklistItem("academic", "unknown"), checklistItem("residency", "unknown")],
    [checklistItem("academic", "unknown"), checklistItem("impact", "unknown"), checklistItem("experience", "unknown")],
    [checklistItem("program", "met")],
  ],
  { residency: "canadian" } // residency answered, so it must not appear even though it's blocked
);
check("impact never produces a gap", !gaps.some((g) => g.field === "impact"));
check("experience never produces a gap", !gaps.some((g) => g.field === "experience"));
check("an answered field is omitted even if it blocked awards", !gaps.some((g) => g.field === "residency"));
check("an unanswered field with unknown checklist status is included", gaps.some((g) => g.field === "academic" && g.blocked === 2));
check("sorted by blocked count descending", gaps[0].field === "academic");

const manyGaps = profileGaps(
  [
    [checklistItem("program", "unknown")],
    [checklistItem("year", "unknown")],
    [checklistItem("academic", "unknown")],
    [checklistItem("need", "unknown")],
  ],
  {}
);
check("profileGaps caps at three rows", manyGaps.length === 3);

// --- profileCompleteness ---

check(
  "all six fields answered is 100%",
  profileCompleteness({
    program: "Computing",
    year: "2",
    academicStanding: "strong",
    financialNeed: "yes",
    residency: "canadian",
    eligibilityGroups: ["Indigenous student"],
  }) === 100
);
check(
  "an explicitly-saved empty eligibilityGroups array counts as answered",
  profileCompleteness({
    program: "Computing",
    year: "2",
    academicStanding: "strong",
    financialNeed: "yes",
    residency: "canadian",
    eligibilityGroups: [],
  }) === 100
);
check(
  "undefined eligibilityGroups does not count as answered",
  profileCompleteness({
    program: "Computing",
    year: "2",
    academicStanding: "strong",
    financialNeed: "yes",
    residency: "canadian",
  }) === Math.round((5 / 6) * 100)
);
check("no fields answered is 0%", profileCompleteness({}) === 0);

// --- subheadCount ---

check("counts non-empty blocks, not rows", subheadCount([5, 0, 17, 0]) === 2);
check("all empty is zero", subheadCount([0, 0, 0, 0]) === 0);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
