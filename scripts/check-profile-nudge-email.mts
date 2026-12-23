// Run with: npx tsx scripts/check-profile-nudge-email.mts (plain "node" can't resolve profile-nudge-email.ts's extensionless import of ./site-url)
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-secret-for-profile-nudge-email-checks";
import { buildProfileNudgeEmail } from "../app/lib/profile-nudge-email.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

function makeAward(id: string, title: string): CatalogueAward {
  return { id, section: "Open to All Students", title, details: "", sourceUrl: "https://example.com", sourceLabel: "Test source", applicationRequired: true };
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

const oneAward = [makeAward("award-1", "Test Memorial Scholarship")];
const oneResult = buildProfileNudgeEmail({ userId: "test-user-id", quickWins: oneAward });
check("singular subject for 1 quick win", oneResult.subject.startsWith("1 scholarship close to a match"));
check("singular body wording for 1 quick win", oneResult.html.includes("scholarship that is close to becoming"));
check("body links to the award's QScout eligibility page", oneResult.html.includes("/eligibility?kind=catalogue&id=award-1"));
check("body includes the award title", oneResult.html.includes("Test Memorial Scholarship"));
check("body links to the QScout homepage with 'Open QScout' text", oneResult.html.includes(">Open QScout<"));

const twoAwards = [makeAward("award-1", "First Award"), makeAward("award-2", "Second Award")];
const twoResult = buildProfileNudgeEmail({ userId: "test-user-id", quickWins: twoAwards });
check("plural subject for 2 quick wins", twoResult.subject.startsWith("2 scholarships close to a match"));
check("plural body wording for 2 quick wins", twoResult.html.includes("scholarships that are close to becoming"));
check("body includes both award titles", twoResult.html.includes("First Award") && twoResult.html.includes("Second Award"));

const sevenAwards = Array.from({ length: 7 }, (_, i) => makeAward(`award-${i}`, `Award ${i}`));
const sevenResult = buildProfileNudgeEmail({ userId: "test-user-id", quickWins: sevenAwards });
check("subject counts all 7 even though only 5 are listed", sevenResult.subject.startsWith("7 scholarships close to a match"));
check("body lists only the first 5 award titles", sevenResult.html.includes("Award 4") && !sevenResult.html.includes("Award 5"));

check("body contains a working unsubscribe link scoped to nudges", oneResult.html.includes("/api/unsubscribe?u=test-user-id&t=nudges&s="));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
