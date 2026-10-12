// Run with: npx tsx scripts/check-compare.mts
import { parseCompareItems, buildCompareColumn, compareHref, MAX_COMPARE } from "../app/lib/compare.ts";
import { scholarships } from "../app/lib/scholarships-data.ts";
import { emptyContext, type CatalogueAward } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}

const cat = (id: string, details: string): CatalogueAward => ({ id, section: "S", title: `T ${id}`, details, sourceUrl: "https://www.queensu.ca/x#f", sourceLabel: "Src", applicationRequired: true });
const catalogue = [
  cat("a", "The award is valued at $1,500. Students must be enrolled full-time. To apply, submit a transcript and a letter of reference by March 1."),
  cat("b", "Awarded for proficiency."), cat("c", "x"), cat("d", "y"),
];
const sid = scholarships[0].id;

const p = parseCompareItems(`static:${sid},catalogue:a,catalogue:a,catalogue:b,catalogue:c`, scholarships, catalogue);
check("dedupe + max 3", p.items.length === MAX_COMPARE && p.items.map((i) => i.id).join() === `${sid},a,b`);
check("over limit reported", p.skipped.join() === "catalogue:c");
const bad = parseCompareItems("foo:1,static:nope,catalogue:zzz,catalogue,:a,static:" + sid, scholarships, catalogue);
check("bad kind/id skipped", bad.items.length === 1 && bad.skipped.length === 5);
check("empty/null", parseCompareItems(null, scholarships, catalogue).items.length === 0 && parseCompareItems("", scholarships, catalogue).items.length === 0);
const odd = [...catalogue, cat("50% off/a b", "z")];
check("literal % id", parseCompareItems("catalogue:50% off/a b", scholarships, odd).items.length === 1);
const round = new URLSearchParams(compareHref(["catalogue:50% off/a b", "catalogue:a"]).split("?")[1]).get("items");
check("href round-trips through URLSearchParams", parseCompareItems(round, scholarships, odd).items.length === 2);
check("href", compareHref(["static:x", "catalogue:a b"]) === "/compare?items=static%3Ax,catalogue%3Aa%20b");

const today = new Date(2026, 9, 10);
const col = buildCompareColumn("catalogue", catalogue[0], today);
check("catalogue amount as published", col.amount === "$1,500");
check("catalogue requirements are published sentences", col.requirements.length > 0 && col.requirements.every((r) => catalogue[0].details.includes(r.replace(/\.$/, ""))));
check("guest has no statuses", col.statuses.length === 0);
check("documents from guide", col.documents.some((d) => /transcript/i.test(d)));
check("apply type + link", col.apply.type === "Apply" && col.apply.url === "https://www.queensu.ca/x#f");
const signed = buildCompareColumn("catalogue", catalogue[0], today, { context: { ...emptyContext, hasProfile: true }, answers: {} });
check("signed-in statuses", signed.statuses.length > 0);
const unk = buildCompareColumn("catalogue", catalogue[1], today);
check("unknown amount labelled", unk.amount === "Amount not published");
check("unknown deadline labelled", unk.deadline.status === "Date unconfirmed");
check("no documents -> empty", unk.documents.length === 0);
const st = buildCompareColumn("static", scholarships[0], today);
check("static amount is published value", st.amount === scholarships[0].value);
check("static requirements verbatim", st.requirements.join() === scholarships[0].requirements.join());
check("static key", st.key === `static:${sid}`);

const ranged = buildCompareColumn("catalogue", cat("r", "Awards ranging from $1,000 to $3,500 are available."), new Date(2026, 9, 10));
check("catalogue range shown verbatim, not its upper bound", ranged.amount === "$1,000 to $3,500");

if (failures) { console.error(`${failures} failed`); process.exit(1); }
