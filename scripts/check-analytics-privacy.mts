// Run with: npx tsx scripts/check-analytics-privacy.mts
// Guards against Supabase recovery tokens (URL hash / ?code=) reaching PostHog.
import { readFileSync } from "node:fs";
import { sanitiseAnalyticsEvent, stripUrlSecrets } from "../app/lib/analytics-privacy.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}

const leaky = "https://qscout.vercel.app/scholarships?q=x&code=abc#access_token=AAA&refresh_token=RRR&type=recovery";
check("stripUrlSecrets drops the hash and token params but keeps harmless params", stripUrlSecrets(leaky) === "https://qscout.vercel.app/scholarships?q=x");
check("stripUrlSecrets leaves non-URL strings alone", stripUrlSecrets("hello #tag") === "hello #tag");

const event = sanitiseAnalyticsEvent({
  event: "$autocapture",
  properties: { $current_url: leaky, $pathname: "/scholarships", $referrer: leaky, $initial_current_url: leaky },
  $set_once: { $initial_current_url: leaky, $initial_referrer: leaky },
});
const serialized = JSON.stringify(event);
check("no token survives in any property, $set_once included", event !== null && !/access_token|refresh_token|code=|#/.test(serialized));

check(
  "events from /reset-password are dropped",
  sanitiseAnalyticsEvent({ event: "$pageview", properties: { $pathname: "/reset-password", $current_url: "https://qscout.vercel.app/reset-password#access_token=A" } }) === null
);
check("null in, null out", sanitiseAnalyticsEvent(null) === null);

const provider = readFileSync("app/components/PostHogProvider.tsx", "utf8");
check("PostHogProvider wires the sanitiser as before_send", /before_send:\s*sanitiseAnalyticsEvent/.test(provider));
check("PostHogProvider disables URL-hash capture", /disable_capture_url_hashes:\s*true/.test(provider));

if (failures > 0) { console.error(`\n${failures} check(s) failed.`); process.exit(1); }
console.log("\nAll checks passed.");
