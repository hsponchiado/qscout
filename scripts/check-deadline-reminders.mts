// Run with: npx tsx scripts/check-deadline-reminders.mts (plain "node" can't resolve deadline-reminders.ts's extensionless import of ./deadline)
import { findQualifyingReminders, type SavedReminderRow } from "../app/lib/deadline-reminders.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

function makeAward(id: string, details: string): CatalogueAward {
  return { id, section: "Open to All Students", title: `Award ${id}`, details, sourceUrl: "https://example.com", sourceLabel: "Test source", applicationRequired: true };
}

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

// Fixed "today" for deterministic tests: August 14, 2026.
const today = new Date(2026, 7, 14);

// Deadline exactly 7 days out (August 21) qualifies.
const sevenDaysAward = makeAward("seven-days", "Applications are due no later than August 21.");
const sevenDaysRow: SavedReminderRow = { userId: "user-1", awardId: "seven-days" };
check(
  "7 days out qualifies",
  findQualifyingReminders([sevenDaysRow], new Map([["seven-days", sevenDaysAward]]), today).length === 1
);

// Deadline 8 days out (August 22) does not qualify.
const eightDaysAward = makeAward("eight-days", "Applications are due no later than August 22.");
const eightDaysRow: SavedReminderRow = { userId: "user-1", awardId: "eight-days" };
check(
  "8 days out does not qualify",
  findQualifyingReminders([eightDaysRow], new Map([["eight-days", eightDaysAward]]), today).length === 0
);

// Deadline today (August 14) qualifies.
const todayAward = makeAward("today-deadline", "Applications are due no later than August 14.");
const todayRow: SavedReminderRow = { userId: "user-1", awardId: "today-deadline" };
check(
  "deadline today qualifies",
  findQualifyingReminders([todayRow], new Map([["today-deadline", todayAward]]), today).length === 1
);

// An award whose id isn't in the catalogue map is excluded.
const missingRow: SavedReminderRow = { userId: "user-1", awardId: "not-in-catalogue" };
check(
  "award missing from catalogue is excluded",
  findQualifyingReminders([missingRow], new Map([["seven-days", sevenDaysAward]]), today).length === 0
);

// An award with no extractable deadline is excluded.
const noDeadlineAward = makeAward("no-deadline", "Please visit the official website for more information.");
const noDeadlineRow: SavedReminderRow = { userId: "user-1", awardId: "no-deadline" };
check(
  "award with no extractable deadline is excluded",
  findQualifyingReminders([noDeadlineRow], new Map([["no-deadline", noDeadlineAward]]), today).length === 0
);

// A deadline already passed this cycle rolls to next year (resolveDeadlineDate's job), so it's far more than 7 days out today.
const pastAward = makeAward("past-deadline", "Applications are due no later than August 1.");
const pastRow: SavedReminderRow = { userId: "user-1", awardId: "past-deadline" };
check(
  "already-passed deadline (rolled to next year) does not qualify",
  findQualifyingReminders([pastRow], new Map([["past-deadline", pastAward]]), today).length === 0
);

// Multiple rows: only the qualifying ones are returned, each with the correct daysUntil.
const mixedRows: SavedReminderRow[] = [sevenDaysRow, eightDaysRow, todayRow];
const mixedCatalogue = new Map([
  ["seven-days", sevenDaysAward],
  ["eight-days", eightDaysAward],
  ["today-deadline", todayAward],
]);
const mixedResults = findQualifyingReminders(mixedRows, mixedCatalogue, today);
check("multiple rows: exactly the 2 qualifying ones are returned", mixedResults.length === 2);
check(
  "multiple rows: daysUntil is correct for the 7-day one",
  mixedResults.find((r) => r.award.id === "seven-days")?.daysUntil === 7
);
check(
  "multiple rows: daysUntil is correct for the today one",
  mixedResults.find((r) => r.award.id === "today-deadline")?.daysUntil === 0
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
