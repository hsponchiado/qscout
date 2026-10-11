// Run with: npx tsx scripts/check-award-route.mts
import { awardHref, catalogueAudience, DEFAULT_LIST_STATE, listStateHref, parseAwardParam, parseListState } from "../app/lib/award-route.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}
const award = (details: string): CatalogueAward => ({ id: "t", section: "S", title: "T", details, sourceUrl: "https://x", sourceLabel: "x", applicationRequired: true });

check("parse static", JSON.stringify(parseAwardParam("static:general-bursary")) === JSON.stringify({ kind: "static", id: "general-bursary" }));
check("parse catalogue keeps colons in id", parseAwardParam("catalogue:a:b")?.id === "a:b");
check("reject null", parseAwardParam(null) === null);
check("reject bad kind", parseAwardParam("other:x") === null);
check("reject empty id", parseAwardParam("static:") === null);
check("reject no separator", parseAwardParam("static") === null);
check("reject leading colon", parseAwardParam(":x") === null);

check("href adds award, keeps other params", awardHref("?view=saved&q=x", "static:a") === "/scholarships?view=saved&q=x&award=static%3Aa");
check("href replaces existing award", awardHref("view=all&award=static%3Aa", "catalogue:b") === "/scholarships?view=all&award=catalogue%3Ab");
check("href removes award", awardHref("?view=all&award=static%3Aa", null) === "/scholarships?view=all");
check("href removes last param to bare path", awardHref("?award=static%3Aa", null) === "/scholarships");
check("href drops chat highlight params", awardHref("?highlight=x&highlightKind=static&view=all", "static:x") === "/scholarships?view=all&award=static%3Ax");

check("list: empty search is defaults", JSON.stringify(parseListState("")) === JSON.stringify(DEFAULT_LIST_STATE));
check("list: parses all params", JSON.stringify(parseListState("?view=saved&q=nursing&sort=deadline&page=3")) === JSON.stringify({ view: "saved", q: "nursing", sort: "deadline", page: 3 }));
check("list: invalid values fall back", JSON.stringify(parseListState("?view=evil&sort=x&page=-2")) === JSON.stringify(DEFAULT_LIST_STATE));
check("list: non-integer page falls back", parseListState("?page=2.5").page === 1 && parseListState("?page=abc").page === 1);
check("list: defaults stay out of the URL", listStateHref("", DEFAULT_LIST_STATE) === "/scholarships");
check("list: writes non-defaults, keeps award", listStateHref("?award=static%3Aa", { view: "all", q: "a b", sort: "deadline", page: 2 }) === "/scholarships?award=static%3Aa&view=all&q=a+b&sort=deadline&page=2");
check("list: resetting to defaults removes params", listStateHref("?view=all&q=x&sort=deadline&page=4&award=static%3Aa", DEFAULT_LIST_STATE) === "/scholarships?award=static%3Aa");
check("list: round-trips", JSON.stringify(parseListState(listStateHref("", { view: "review", q: "Ünï & co", sort: "match", page: 5 }).split("?")[1])) === JSON.stringify({ view: "review", q: "Ünï & co", sort: "match", page: 5 }));
check("href round-trips through parse", parseAwardParam(new URLSearchParams(awardHref("", "catalogue:x-y").split("?")[1]).get("award"))?.id === "x-y");

check("audience: open to", catalogueAudience(award("Founded by the late James H. Stitt, Q.C. Open to all undergraduate students, including those in the graduating year. Apply by 1 February.")) === "Open to all undergraduate students, including those in the graduating year.");
check("audience: strips donor history lead", catalogueAudience(award("Established in May 2020 by the Estate of June Brayshaw and awarded on the basis of academic excellence to students entering first year of any first-entry undergraduate degree program.")) === "Awarded on the basis of academic excellence to students entering first year of any first-entry undergraduate degree program.");
check("audience: plain awarded sentence", catalogueAudience(award("Established in 2003. Last revised in March 2026. Awarded on the basis of academic excellence to students entering first year.")) === "Awarded on the basis of academic excellence to students entering first year.");
check("audience: none when no student sentence", catalogueAudience(award("Founded by Sir James R. Gowan, K.C.M.G. Awarded for the best collection of Canadian plants.")) === null);
check("audience: none when only history mentions students", catalogueAudience(award("Established by former students of the department. Value varies.")) === null);
check("audience: degree-abbreviation fragment is cut", catalogueAudience(award("Established by Frank B. Lee, B.Sc. 1945 and awarded to students in Engineering.")) === "Awarded to students in Engineering.");
check("audience: lowercase fragment is cut", catalogueAudience(award("and awarded on the basis of need to students in Commerce.")) === "Awarded on the basis of need to students in Commerce.");
check("audience: last revised lead is cut", catalogueAudience(award("Last revised in April 2025 and awarded to an undergraduate student in any year.")) === "Awarded to an undergraduate student in any year.");
check("audience: preference clause skipped", catalogueAudience(award("Value varies. First preference will be given to students who are from China.")) === null);
check("audience: preference skipped, later sentence used", catalogueAudience(award("Preference will be given to students from Ontario. Open to students in any faculty.")) === "Open to students in any faculty.");
check("audience: rejoins sentence split after degree abbreviation", catalogueAudience(award("Established in the 1860's and awarded to the two students graduating with honours B.A. and honours B.Sc. degrees respectively, who have the best records.")) === "Awarded to the two students graduating with honours B.A. and honours B.Sc. degrees respectively, who have the best records.");

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log("\nAll award-route checks passed.");
