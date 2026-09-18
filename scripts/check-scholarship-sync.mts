// Run with: npx tsx scripts/check-scholarship-sync.mts
import { computeDeactivationIds, type ExistingScholarshipRow } from "../app/lib/scholarship-sync.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

// An award missing from a succeeded source's results is deactivated.
const rows1: ExistingScholarshipRow[] = [{ id: "award-a", sourceUrl: "https://a.example", isActive: true }];
check(
  "missing award from a succeeded source is deactivated",
  computeDeactivationIds(rows1, ["https://a.example"], new Set()).length === 1
);

// An award from a source that failed this run is left active, even though
// it's absent from scrapedIds (the scrape never ran for it).
const rows2: ExistingScholarshipRow[] = [{ id: "award-b", sourceUrl: "https://b.example", isActive: true }];
check(
  "award from a failed source is not deactivated",
  computeDeactivationIds(rows2, [], new Set()).length === 0
);

// An award still present in its (succeeded) source's results stays active.
const rows3: ExistingScholarshipRow[] = [{ id: "award-c", sourceUrl: "https://c.example", isActive: true }];
check(
  "award still present in scrape results stays active",
  computeDeactivationIds(rows3, ["https://c.example"], new Set(["award-c"])).length === 0
);

// An already-inactive row is never re-included in the deactivation list.
const rows4: ExistingScholarshipRow[] = [{ id: "award-d", sourceUrl: "https://d.example", isActive: false }];
check(
  "already-inactive row is not re-included",
  computeDeactivationIds(rows4, ["https://d.example"], new Set()).length === 0
);

// Two sources in the same run, one succeeding and one failing: only the
// succeeding source's missing award gets deactivated.
const rows5: ExistingScholarshipRow[] = [
  { id: "award-e", sourceUrl: "https://e.example", isActive: true },
  { id: "award-f", sourceUrl: "https://f.example", isActive: true },
];
const result5 = computeDeactivationIds(rows5, ["https://e.example"], new Set());
check(
  "mixed success/failure run: only the succeeded source's missing award is deactivated",
  result5.length === 1 && result5[0] === "award-e"
);

// A stored source_url carries the award's own anchor fragment, while succeededUrls holds the plain
// page URL. The two must still match, or a successful run would deactivate nothing at all.
const rows6: ExistingScholarshipRow[] = [
  { id: "award-g", sourceUrl: "https://g.example/page#award-g-anchor", isActive: true },
  { id: "award-h", sourceUrl: "https://g.example/page#award-h-anchor", isActive: true },
];
const result6 = computeDeactivationIds(rows6, ["https://g.example/page"], new Set(["award-h"]));
check(
  "anchored source_url still matches its plain source page URL",
  result6.length === 1 && result6[0] === "award-g"
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
