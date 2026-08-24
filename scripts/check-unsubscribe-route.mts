// Run with: npx tsx scripts/check-unsubscribe-route.mts (unsubscribe-columns.ts imports unsubscribe-token.ts via an extensionless path, which plain node can't resolve)
import { COLUMN_BY_TYPE } from "../app/lib/unsubscribe-columns.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

check("reminders maps to deadline_reminders_enabled, not profile_nudge_emails_enabled", COLUMN_BY_TYPE.reminders === "deadline_reminders_enabled" && COLUMN_BY_TYPE.reminders !== "profile_nudge_emails_enabled");
check("nudges maps to profile_nudge_emails_enabled, not deadline_reminders_enabled", COLUMN_BY_TYPE.nudges === "profile_nudge_emails_enabled" && COLUMN_BY_TYPE.nudges !== "deadline_reminders_enabled");
check("the two types map to two distinct columns", COLUMN_BY_TYPE.reminders !== COLUMN_BY_TYPE.nudges);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
