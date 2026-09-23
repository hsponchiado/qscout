// Run with: npx tsx scripts/check-auth-throttle.mts (plain "node" can't resolve
// auth-throttle.ts's extensionless import of ./supabase-admin)
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

// The counter is only an honest rate limit while spending it requires actually sending
// mail. Two ways that pairing can silently break: the send route stops consuming budget
// before it sends, or some other file goes back to requesting codes straight from the
// browser (which never reaches the counter at all).
const SEND_OTP_ROUTE = "app/api/auth/send-otp/route.ts";
const sendOtpSource = readFileSync(SEND_OTP_ROUTE, "utf8");
const throttledAt = sendOtpSource.indexOf("checkThrottle(");
const signUpAt = sendOtpSource.search(/auth\.(signUp|resend)\(/);

check(`${SEND_OTP_ROUTE} consumes the throttle`, throttledAt !== -1);
check(`${SEND_OTP_ROUTE} sends the code`, signUpAt !== -1);
check(
  `${SEND_OTP_ROUTE} consumes the throttle before sending, so a send can never skip the counter`,
  throttledAt !== -1 && signUpAt !== -1 && throttledAt < signUpAt
);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const bypassers = sourceFiles("app").filter(
  (path) => path !== SEND_OTP_ROUTE && /auth\.(signUp|resend)\(/.test(readFileSync(path, "utf8"))
);
check(
  `no file outside ${SEND_OTP_ROUTE} calls auth.signUp()/auth.resend() directly${bypassers.length ? ` (found: ${bypassers.join(", ")})` : ""}`,
  bypassers.length === 0
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
