// Run with: npx tsx scripts/check-queens-email.mts
import { readFileSync } from "node:fs";
import { isQueensEmail } from "../app/lib/queens-email.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}

for (const ok of ["20abc1@queensu.ca", "first.last@queensu.ca", "a@queensu.ca", "jane_doe-2@QueensU.ca", " x.y@queensu.ca "]) check(`accepts ${ok}`, isQueensEmail(ok));
for (const bad of ["someone@gmail.com", "x@queensu.ca.evil.com", "x@sub.queensu.ca", "@queensu.ca", ".x@queensu.ca", "x.@queensu.ca", "a..b@queensu.ca", "a b@queensu.ca", "a@b@queensu.ca", "", "x@queensuxca"]) check(`rejects ${JSON.stringify(bad)}`, !isQueensEmail(bad));

const route = readFileSync("app/api/auth/send-otp/route.ts", "utf8");
check("send-otp rejects non-Queen's emails before the throttle", route.indexOf("isQueensEmail(email)") !== -1 && route.indexOf("isQueensEmail(email)") < route.indexOf("checkThrottle("));

if (failures) { console.error(`${failures} check(s) failed.`); process.exit(1); }
console.log("All checks passed.");
