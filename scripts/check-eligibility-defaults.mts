// Run with: npx tsx scripts/check-eligibility-defaults.mts (plain "node" can't resolve scholarships-data.ts's extensionless import of ./catalogue-matching)
import { deriveStaticAnswers, isResolvedFromProfile } from "../app/lib/scholarships-data.ts";
import { catalogueProfileDefaults, emptyContext, type CatalogueAward, type ScholarshipContext } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const withFinancialNeed: ScholarshipContext = { ...emptyContext, financialNeed: "yes" };
const defaults = deriveStaticAnswers(withFinancialNeed);
check("deriveStaticAnswers resolves financial need to yes when profile says yes", defaults["general-bursary"].need === "yes");

const withoutFinancialNeed: ScholarshipContext = { ...emptyContext, financialNeed: "unsure" };
const unresolvedDefaults = deriveStaticAnswers(withoutFinancialNeed);
check("deriveStaticAnswers leaves financial need unsure when profile doesn't know", unresolvedDefaults["general-bursary"].need === "unsure");

check("isResolvedFromProfile is true when current value matches a definite default", isResolvedFromProfile("yes", "yes") === true);
check("isResolvedFromProfile is false when current value differs from the default", isResolvedFromProfile("no", "yes") === false);
check("isResolvedFromProfile is false when the default itself is unsure", isResolvedFromProfile("unsure", "unsure") === false);
check("isResolvedFromProfile is false when there is no default at all", isResolvedFromProfile("yes", undefined) === false);

function award(details: string): CatalogueAward {
  return { id: "test-award", section: "Test", title: "Test Award", details, sourceUrl: "https://example.com", sourceLabel: "Test", applicationRequired: false };
}

const residencyAward = award("Open to Canadian citizens and permanent residents.");
const matchingResidency: ScholarshipContext = { ...emptyContext, residency: "canadian" };
const mismatchedResidency: ScholarshipContext = { ...emptyContext, residency: "international" };
const unsetResidency: ScholarshipContext = { ...emptyContext, residency: "unsure" };

const matchDefaults = catalogueProfileDefaults(residencyAward, matchingResidency);
check("catalogueProfileDefaults resolves a matching residency signal to yes", matchDefaults[`${residencyAward.id}-residency`] === "yes");

const mismatchDefaults = catalogueProfileDefaults(residencyAward, mismatchedResidency);
check("catalogueProfileDefaults leaves a mismatched residency signal unresolved (not yes, not no)", mismatchDefaults[`${residencyAward.id}-residency`] === undefined);

const unsetDefaults = catalogueProfileDefaults(residencyAward, unsetResidency);
check("catalogueProfileDefaults leaves an unset residency signal unresolved", unsetDefaults[`${residencyAward.id}-residency`] === undefined);

const impactAward = award("Demonstrated leadership and community impact required.");
const anyContext: ScholarshipContext = { ...emptyContext, residency: "canadian", financialNeed: "yes" };
const impactDefaults = catalogueProfileDefaults(impactAward, anyContext);
check("catalogueProfileDefaults never resolves the impact signal (no profile field covers it)", impactDefaults[`${impactAward.id}-impact`] === undefined);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
