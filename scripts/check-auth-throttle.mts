// Run with: npx tsx scripts/check-auth-throttle.mts (plain "node" can't resolve
// auth-throttle.ts's extensionless import of ./supabase-admin)
import {
  normalizeEmail,
  emailThrottleIdentifier,
  ipThrottleIdentifier,
  OTP_EMAIL_LIMIT,
  OTP_IP_LIMIT,
  OTP_WINDOW_SECONDS,
} from "../app/lib/auth-throttle.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

check("normalizeEmail lowercases and trims", normalizeEmail("  Test@Queensu.CA  ") === "test@queensu.ca");
check(
  "emailThrottleIdentifier normalizes the email inside the identifier",
  emailThrottleIdentifier("Test@Queensu.CA") === "email-otp:test@queensu.ca"
);
check(
  "two different-cased versions of the same email produce the same identifier",
  emailThrottleIdentifier("a@queensu.ca") === emailThrottleIdentifier("A@QUEENSU.CA")
);
check(
  "email and IP identifiers use distinct namespaces so the same raw string can never collide across the two",
  emailThrottleIdentifier("1.2.3.4") !== ipThrottleIdentifier("1.2.3.4")
);
check(
  "the per-IP limit is higher than the per-email limit (one IP can legitimately serve many students)",
  OTP_IP_LIMIT > OTP_EMAIL_LIMIT
);
check("the throttle window is a positive number of seconds", OTP_WINDOW_SECONDS > 0);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
