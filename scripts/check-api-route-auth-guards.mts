// Run with: npx tsx scripts/check-api-route-auth-guards.mts
// (plain node can't resolve these route files' extensionless internal
// imports or Next.js's package-exports-mapped "next/server" -- same
// constraint documented in check-unsubscribe-route.mts.)
//
// Calls the REAL exported Next.js route handlers directly (no HTTP server,
// no network) with requests that carry no credentials, an empty bearer
// token, or a wrong cron secret, and asserts every one is rejected with 401
// before any database or third-party API call happens. This is a security
// regression guard, not a general-purpose test suite: it only exercises the
// "reject unauthorized request" path, since the "accept a valid session"
// path requires a live Supabase project (see the security audit report for
// how that was verified live, including full cross-account access testing
// with disposable accounts).
process.env.CRON_SECRET = "test-cron-secret-for-audit-checks";

import { POST as chatPost } from "../app/api/chat/route.ts";
import { GET as deadlineRemindersGet } from "../app/api/cron/deadline-reminders/route.ts";
import { GET as profileNudgesGet } from "../app/api/cron/profile-nudges/route.ts";
import { GET as scrapeScholarshipsGet } from "../app/api/cron/scrape-scholarships/route.ts";

let failures = 0;
async function check(name: string, response: Response, expectedStatus: number) {
  const ok = response.status === expectedStatus;
  if (ok) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name} (expected ${expectedStatus}, got ${response.status})`);
  }
}

// --- /api/chat: requires a Supabase session bearer token ---

await check(
  "POST /api/chat with no Authorization header is rejected",
  await chatPost(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages: [] }) })),
  401
);

await check(
  "POST /api/chat with a malformed Authorization header (not 'Bearer ...') is rejected",
  await chatPost(new Request("http://localhost/api/chat", { method: "POST", headers: { authorization: "Basic dXNlcjpwYXNz" }, body: JSON.stringify({ messages: [] }) })),
  401
);

await check(
  "POST /api/chat with an empty bearer token is rejected",
  await chatPost(new Request("http://localhost/api/chat", { method: "POST", headers: { authorization: "Bearer " }, body: JSON.stringify({ messages: [] }) })),
  401
);

// --- cron routes: require the exact CRON_SECRET as a bearer token ---

const cronRoutes: [string, (request: Request) => Promise<Response>][] = [
  ["/api/cron/deadline-reminders", deadlineRemindersGet],
  ["/api/cron/profile-nudges", profileNudgesGet],
  ["/api/cron/scrape-scholarships", scrapeScholarshipsGet],
];

for (const [path, handler] of cronRoutes) {
  await check(
    `GET ${path} with no Authorization header is rejected`,
    await handler(new Request(`http://localhost${path}`)),
    401
  );
  await check(
    `GET ${path} with a wrong bearer secret is rejected`,
    await handler(new Request(`http://localhost${path}`, { headers: { authorization: "Bearer wrong-secret-guess" } })),
    401
  );
  await check(
    `GET ${path} with the real secret but no "Bearer " prefix is rejected`,
    await handler(new Request(`http://localhost${path}`, { headers: { authorization: process.env.CRON_SECRET! } })),
    401
  );
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
