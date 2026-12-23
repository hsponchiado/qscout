// Run with: npx tsx scripts/check-reminder-email.mts (plain "node" can't resolve reminder-email.ts's extensionless import of ./site-url)
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-secret-for-reminder-email-checks";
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

const sevenDaysInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 7 };
const sevenDaysResult = buildReminderEmail(sevenDaysInput);
check("subject includes the award title", sevenDaysResult.subject.includes("Test Memorial Scholarship"));
check("subject uses plural 'days' for daysUntil=7", sevenDaysResult.subject.includes("7 days"));
check("body quotes the deadline text exactly as published (not reformatted)", sevenDaysResult.html.includes("31st March"));
check("body links to the award's official source URL", sevenDaysResult.html.includes("https://www.queensu.ca/registrar/financial-aid/example"));
check("subject is not escalated when no applicationStatus is passed", sevenDaysResult.subject.startsWith("Reminder:"));

const oneDayInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 1 };
const oneDayResult = buildReminderEmail(oneDayInput);
check("subject uses singular 'day' for daysUntil=1", oneDayResult.subject.includes("1 day") && !oneDayResult.subject.includes("1 days"));

const todayInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 0 };
const todayResult = buildReminderEmail(todayInput);
check("subject says 'closes today' for daysUntil=0", todayResult.subject.includes("closes today"));
check("body says 'today' not '0 days' for daysUntil=0", todayResult.html.includes("that's today") && !todayResult.html.includes("0 days"));

const notStartedInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 7, applicationStatus: "not-started" };
const notStartedResult = buildReminderEmail(notStartedInput);
check("not-started subject is escalated", notStartedResult.subject.startsWith("Still marked not started:"));
check("not-started body says the status is still marked not started", notStartedResult.html.includes("is still marked <strong>Not started</strong>"));
check("not-started body still quotes the exact published deadline text", notStartedResult.html.includes("31st March"));

const inProgressInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 7, applicationStatus: "in-progress" };
const inProgressResult = buildReminderEmail(inProgressInput);
check("in-progress subject is NOT escalated", inProgressResult.subject.startsWith("Reminder:"));
check("in-progress body does NOT say the status is still marked not started", !inProgressResult.html.includes("is still marked <strong>Not started</strong>"));

check("body contains a working unsubscribe link scoped to reminders", sevenDaysResult.html.includes("/api/unsubscribe?u=test-user-id&t=reminders&s="));
check("body still links to Settings for full preference control", sevenDaysResult.html.includes(">Settings</a>"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
