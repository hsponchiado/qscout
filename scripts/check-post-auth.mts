// Run with: npx tsx scripts/check-post-auth.mts
import { detailSignInHref, parsePostAuth, safeNext, saveSignInHref } from "../app/lib/post-auth.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}

check("accepts /scholarships", safeNext("/scholarships") === "/scholarships");
check("accepts path with query", safeNext("/scholarships?highlight=a&highlightKind=static") !== null);
for (const bad of ["https://evil.com", "//evil.com", "javascript:alert(1)", "/\\evil.com", "evil.com", "", null, undefined, "/a\nb"]) {
  check(`rejects ${JSON.stringify(bad)}`, safeNext(bad as string | null) === null);
}
check("parse: missing next is null", parsePostAuth("?save=static:x") === null);
check("parse: bad next is null", parsePostAuth("?next=//evil.com") === null);
const p = parsePostAuth("?next=%2Fscholarships&save=catalogue%3Aminkler-f-w");
check("parse: next and save", p?.next === "/scholarships" && p.save?.kind === "catalogue" && p.save.id === "minkler-f-w");
check("parse: invalid save kind dropped", parsePostAuth("?next=/scholarships&save=evil:x")?.save === null);
check("parse: save id with slash dropped", parsePostAuth("?next=/scholarships&save=static:a/b")?.save === null);
const round = parsePostAuth(saveSignInHref("static", "general-bursary").slice(1));
check("saveSignInHref round-trips", round?.save?.id === "general-bursary" && round.next.startsWith("/scholarships?highlight=general-bursary"));
const panel = parsePostAuth(saveSignInHref("catalogue", "minkler-f-w", true).slice(1));
check("saveSignInHref from panel keeps award", panel?.save?.id === "minkler-f-w" && new URLSearchParams(panel.next.split("?")[1]).get("award") === "catalogue:minkler-f-w");
check("saveSignInHref from panel next is still safe", safeNext(panel?.next) === panel?.next);
check("saveSignInHref from row has no award", !round?.next.includes("award="));
const detail = parsePostAuth(detailSignInHref("catalogue", "minkler-f-w").slice(1));
check("detailSignInHref returns to the open panel without saving", detail?.save === null && new URLSearchParams(detail.next.split("?")[1]).get("award") === "catalogue:minkler-f-w" && safeNext(detail.next) === detail.next);
check("detailSignInHref sign-up adds auth=sign-up", new URLSearchParams(detailSignInHref("static", "general-bursary", true).slice(2)).get("auth") === "sign-up");

if (failures) { console.error(`${failures} check(s) failed.`); process.exit(1); }
console.log("All checks passed.");
