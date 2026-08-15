// Run with: npx tsx scripts/check-reminder-email.mts (plain "node" can't resolve reminder-email.ts's extensionless import of ./site-url)
import { buildReminderEmail, type ReminderEmailInput } from "../app/lib/reminder-email.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

function makeAward(overrides: Partial<CatalogueAward> = {}): CatalogueAward {
  return {
    id: "test-award",
    section: "Open to All Students",
    title: "Test Memorial Scholarship",
    details: "Applications are due no later than 31st March.",
    sourceUrl: "https://www.queensu.ca/registrar/financial-aid/example",
    sourceLabel: "Test source",
    applicationRequired: true,
    ...overrides,
  };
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

const sevenDaysInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 7 };
const sevenDaysResult = buildReminderEmail(sevenDaysInput);
check("subject includes the award title", sevenDaysResult.subject.includes("Test Memorial Scholarship"));
check("subject uses plural 'days' for daysUntil=7", sevenDaysResult.subject.includes("7 days"));
check("body quotes the deadline text exactly as published (not reformatted)", sevenDaysResult.html.includes("31st March"));
check("body links to the award's official source URL", sevenDaysResult.html.includes("https://www.queensu.ca/registrar/financial-aid/example"));

const oneDayInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 1 };
const oneDayResult = buildReminderEmail(oneDayInput);
check("subject uses singular 'day' for daysUntil=1", oneDayResult.subject.includes("1 day") && !oneDayResult.subject.includes("1 days"));

const todayInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 0 };
const todayResult = buildReminderEmail(todayInput);
check("subject says 'closes today' for daysUntil=0", todayResult.subject.includes("closes today"));
check("body says 'today' not '0 days' for daysUntil=0", todayResult.html.includes("that's today") && !todayResult.html.includes("0 days"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
