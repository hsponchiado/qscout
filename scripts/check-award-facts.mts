// Run with: npx tsx scripts/check-award-facts.mts
import { amountDisplay, awardFacts, amountBucket, cycleLabel, deadlineSoonestCompare, parseAmount } from "../app/lib/award-facts.ts";
import { scholarships } from "../app/lib/scholarships-data.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}
const award = (details: string): CatalogueAward => ({ id: "t", section: "S", title: "T", details, sourceUrl: "https://x", sourceLabel: "x", applicationRequired: true });
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);

const a = award("Apply by October 31 for this $2,000 award.");
check("open before deadline", awardFacts(a, d(2026, 10, 10)).deadline.status === "Open");
check("open on deadline day", awardFacts(a, d(2026, 10, 31)).deadline.status === "Open");
check("closed after deadline", awardFacts(a, d(2026, 11, 1)).deadline.status === "Closed");
check("reopens Sept 1", awardFacts(award("Deadline: March 1."), d(2026, 9, 1)).deadline.status === "Open");
check("label with cycle", awardFacts(a, d(2026, 10, 10)).deadline.label === "Oct 31 · 2026–27 cycle");
check("Feb deadline cycle belongs to prior Sept", awardFacts(award("due February 15"), d(2026, 10, 10)).deadline.label === "Feb 15 · 2026–27 cycle");
check("Aug deadline seen in July", awardFacts(award("due August 4"), d(2026, 7, 1)).deadline.label === "Aug 4 · 2025–26 cycle");
check("cycle across Sept boundary", cycleLabel(d(2026, 8, 31)) === "2025–26 cycle" && cycleLabel(d(2026, 9, 1)) === "2026–27 cycle");
const none = awardFacts(award("Awarded for general proficiency."), d(2026, 10, 10));
check("no date is unconfirmed", none.deadline.status === "Date unconfirmed" && none.deadline.label === "Date unconfirmed" && none.deadline.date === null);

const gb = scholarships.find((s) => s.id === "general-bursary")!;
const gbFacts = (t: Date) => awardFacts(gb, t);
check("GB Oct: next Oct 31, verified", gbFacts(d(2026, 10, 10)).deadline.label === "Oct 31 · 2026–27 cycle" && gbFacts(d(2026, 10, 10)).deadline.verified && gbFacts(d(2026, 10, 10)).deadline.status === "Open");
check("GB Nov: next Feb 15", gbFacts(d(2026, 11, 20)).deadline.label === "Feb 15 · 2026–27 cycle");
check("GB Mar: next Aug 4", gbFacts(d(2027, 3, 1)).deadline.label === "Aug 4 · 2026–27 cycle");
check("GB after Aug 4: Closed with next-window note", gbFacts(d(2027, 8, 10)).deadline.status === "Closed" && gbFacts(d(2027, 8, 10)).deadline.note === "Closed · next application opens early September (deadline Oct 31)");
check("GB Sept 1 reopens to Oct 31", gbFacts(d(2027, 9, 1)).deadline.status === "Open" && gbFacts(d(2027, 9, 1)).deadline.label.startsWith("Oct 31"));
check("GB no note while open", gbFacts(d(2026, 10, 10)).deadline.note === undefined);
check("GB lists other cycles", (gbFacts(d(2026, 10, 10)).deadline.others ?? "").includes("Feb 15") && (gbFacts(d(2026, 10, 10)).deadline.others ?? "").includes("Aug 4"));
check("GB provenance verified", gbFacts(d(2026, 10, 10)).provenance === "Verified on official page");
const stepsOnly = scholarships.find((s) => s.id !== "general-bursary" && (s.steps?.length ?? 0) > 0);
check("static with verified steps but unverified date says only the steps are verified", !stepsOnly || awardFacts(stepsOnly, d(2026, 10, 10)).provenance === "How to apply verified on official page");
check("catalogue provenance", awardFacts(a, d(2026, 10, 10)).provenance === "From the published description");

check("range -> upper bound", parseAmount("$1,000 to $3,500 (set by the institution)") === 3500);
check("up to", parseAmount("Up to $5,000") === 5000);
check("amount varies", parseAmount("Amount varies") === null);
check("threshold sentences skipped", parseAmount("Applicants must have a minimum of $5,000 in income. The award is valued at $1,500.") === 1500);
check("only threshold -> null", parseAmount("Recipients must have at least $5,000 in savings.") === null);
check("value sentence preferred", parseAmount("Tuition is $20,000. The bursary is worth $800.") === 800);
check("absent", parseAmount(undefined) === null);
check("buckets", amountBucket(999) === "under-1000" && amountBucket(1000) === "1000-5000" && amountBucket(5000) === "1000-5000" && amountBucket(5001) === "over-5000" && amountBucket(null) === "not-published");
check("static amount bucket", awardFacts(gb, d(2026, 10, 10)).amountBucket === "not-published");
check("catalogue amount bucket", awardFacts(a, d(2026, 10, 10)).amountBucket === "1000-5000");

const today = d(2026, 11, 15);
const sorted = [awardFacts(award("due October 1"), today), none, awardFacts(award("due December 5"), today), awardFacts(award("due November 20"), today)].map((f) => f.deadline).sort(deadlineSoonestCompare);
check("soonest order", sorted.map((f) => f.status).join() === "Open,Open,Date unconfirmed,Closed" && sorted[0].label.startsWith("Nov 20"));

// Display never collapses a range or several figures into one number (final review finding #4).
check("display: range verbatim", amountDisplay("Awards ranging from $1,000 to $3,500 are available.") === "$1,000 to $3,500");
check("display: per-year + total is not shown as the total", amountDisplay("The scholarship is $2,500 per year for four years ($10,000 total).") === "See published amount");
check("display: several awards of different values", amountDisplay("Two awards of $1,000 and one of $5,000.") === "See published amount");
check("display: one figure", amountDisplay("The award is valued at $1,500.") === "$1,500");
check("display: none", amountDisplay("Amount varies.") === null);
check("catalogue label uses display", awardFacts(award("Awards ranging from $1,000 to $3,500 are available."), d(2026, 10, 10)).amountLabel === "$1,000 to $3,500" && awardFacts(award("No figure."), d(2026, 10, 10)).amountLabel === "Amount not published");
const cnf = scholarships.find((s) => s.id === "cnf-nursing-bursary")!;
check("CNF funder-wide total is not an individual amount", awardFacts(cnf, d(2026, 10, 10)).amountBucket === "not-published" && awardFacts(cnf, d(2026, 10, 10)).amountLabel === cnf.value);

if (failures) { console.error(`${failures} failed`); process.exit(1); }
