// Run with: node scripts/check-unsubscribe-token.mts
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-secret-for-unsubscribe-token-checks";
import { buildUnsubscribeToken, verifyUnsubscribeToken } from "../app/lib/unsubscribe-token.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const token = buildUnsubscribeToken("user-1", "reminders");
check("a token verifies successfully for the exact user and type it was built for", verifyUnsubscribeToken("user-1", "reminders", token));
check("the same token fails verification against a different user id", !verifyUnsubscribeToken("user-2", "reminders", token));
check("the same token fails verification against a different type", !verifyUnsubscribeToken("user-1", "nudges", token));
check("an arbitrary garbage string fails verification", !verifyUnsubscribeToken("user-1", "reminders", "not-a-real-token"));

const nudgesToken = buildUnsubscribeToken("user-1", "nudges");
check("tokens for the same user but different types are different", nudgesToken !== token);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
