// Run with: npx tsx scripts/check-eligibility-defaults.mts (plain "node" can't resolve scholarships-data.ts's extensionless import of ./catalogue-matching)
import { deriveStaticAnswers, isResolvedFromProfile, scholarships } from "../app/lib/scholarships-data.ts";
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

const generalBursaryWithNeed: ScholarshipContext = { ...emptyContext, studyStage: "current-undergrad", financialNeed: "yes", residency: "canadian" };
const generalBursaryRaw = deriveStaticAnswers(generalBursaryWithNeed)["general-bursary"];
check("deriveStaticAnswers still returns unsure filler for fields it can't determine (this is correct FOR /scholarships, the raw map itself should not change)", generalBursaryRaw.aid === "unsure" && generalBursaryRaw.fullTime === "unsure");
check("deriveStaticAnswers resolves need to yes and residency to the profile's actual value when both are known", generalBursaryRaw.need === "yes" && generalBursaryRaw.residency === "canadian");

const emptyProfile = deriveStaticAnswers(emptyContext)["general-bursary"];
check("deriveStaticAnswers DOES resolve enrolled to yes purely from emptyContext's hardcoded studyStage, with no real profile involved (this is the exact bug class Fix 1-3 closed: /eligibility must not treat emptyContext as a real profile) -- this assertion documents the raw function's actual behavior so a future reader understands why /eligibility must both load the real profile AND filter its output, not just one or the other", emptyProfile.enrolled === "yes");

// Mirrors the profileDefaults filter in app/scholarship-check/page.tsx: drop "unsure"/falsy filler
// and anything that isn't one of the question's own valid option values.
const generalBursaryQuestions = scholarships.find((scholarship) => scholarship.id === "general-bursary")!.questions;
const validOptionValues: Record<string, Set<string>> = Object.fromEntries(generalBursaryQuestions.map((question) => [question.id, new Set(question.options.map((option) => option.value))]));
const filteredGeneralBursary = Object.fromEntries(Object.entries(generalBursaryRaw).filter(([questionId, value]) => value && value !== "unsure" && validOptionValues[questionId]?.has(value)));
check("the profileDefaults filter drops unsure filler (aid, fullTime) and keeps only definite, valid answers (need, residency)", filteredGeneralBursary.aid === undefined && filteredGeneralBursary.fullTime === undefined && filteredGeneralBursary.need === "yes" && filteredGeneralBursary.residency === "canadian");

const nonNursingProgram: ScholarshipContext = { ...emptyContext, program: "Biology" };
check("cnf-nursing-bursary auto-disqualifies a student in any concrete non-nursing program (Queen's onboarding has no Nursing option, so any real choice other than Other means they're not a nursing student)", deriveStaticAnswers(nonNursingProgram)["cnf-nursing-bursary"].nursing === "no");

const otherProgram: ScholarshipContext = { ...emptyContext, program: "Other" };
check("cnf-nursing-bursary stays unsure for \"Other\", since a real Queen's nursing student would have to pick Other (Nursing isn't in the onboarding list)", deriveStaticAnswers(otherProgram)["cnf-nursing-bursary"].nursing === "unsure");

const noProgram: ScholarshipContext = { ...emptyContext, program: "" };
check("cnf-nursing-bursary stays unsure when no program is set at all", deriveStaticAnswers(noProgram)["cnf-nursing-bursary"].nursing === "unsure");

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
