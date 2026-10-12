// Run with: npx tsx scripts/check-eligibility-defaults.mts (plain "node" can't resolve scholarships-data.ts's extensionless import of ./catalogue-matching)
import { deriveStaticAnswers, isResolvedFromProfile, scholarships, staticQuestionBasis } from "../app/lib/scholarships-data.ts";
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

const withFinancialNeed: ScholarshipContext = { ...emptyContext, hasProfile: true, financialNeed: "yes" };
const defaults = deriveStaticAnswers(withFinancialNeed);
check("deriveStaticAnswers resolves financial need to yes when profile says yes", defaults["general-bursary"].need === "yes");

const withoutFinancialNeed: ScholarshipContext = { ...emptyContext, hasProfile: true, financialNeed: "unsure" };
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
const matchingResidency: ScholarshipContext = { ...emptyContext, hasProfile: true, residency: "canadian" };
const mismatchedResidency: ScholarshipContext = { ...emptyContext, hasProfile: true, residency: "international" };
const unsetResidency: ScholarshipContext = { ...emptyContext, hasProfile: true, residency: "unsure" };

const matchDefaults = catalogueProfileDefaults(residencyAward, matchingResidency);
check("catalogueProfileDefaults resolves a matching residency signal to yes", matchDefaults[`${residencyAward.id}-residency`] === "yes");

const mismatchDefaults = catalogueProfileDefaults(residencyAward, mismatchedResidency);
check("catalogueProfileDefaults leaves a mismatched residency signal unresolved (not yes, not no)", mismatchDefaults[`${residencyAward.id}-residency`] === undefined);

const unsetDefaults = catalogueProfileDefaults(residencyAward, unsetResidency);
check("catalogueProfileDefaults leaves an unset residency signal unresolved", unsetDefaults[`${residencyAward.id}-residency`] === undefined);

const impactAward = award("Demonstrated leadership and community impact required.");
const anyContext: ScholarshipContext = { ...emptyContext, hasProfile: true, residency: "canadian", financialNeed: "yes" };
const impactDefaults = catalogueProfileDefaults(impactAward, anyContext);
check("catalogueProfileDefaults never resolves the impact signal (no profile field covers it)", impactDefaults[`${impactAward.id}-impact`] === undefined);

const generalBursaryWithNeed: ScholarshipContext = { ...emptyContext, hasProfile: true, studyStage: "current-undergrad", financialNeed: "yes", residency: "canadian" };
const generalBursaryRaw = deriveStaticAnswers(generalBursaryWithNeed)["general-bursary"];
check("deriveStaticAnswers still returns unsure filler for fields it can't determine (this is correct FOR /scholarships, the raw map itself should not change)", generalBursaryRaw.aid === "unsure" && generalBursaryRaw.fullTime === "unsure");
check("deriveStaticAnswers resolves need to yes and residency to the profile's actual value when both are known", generalBursaryRaw.need === "yes" && generalBursaryRaw.residency === "canadian");

const emptyProfile = deriveStaticAnswers(emptyContext)["general-bursary"];
check("deriveStaticAnswers resolves nothing without a real saved profile: emptyContext's placeholder studyStage no longer answers \"enrolled\", and every general-bursary field stays unsure", Object.values(emptyProfile).every((value) => value === "unsure"));

// Mirrors the profileDefaults filter in app/scholarship-check/page.tsx: drop "unsure"/falsy filler
// and anything that isn't one of the question's own valid option values.
const generalBursaryQuestions = scholarships.find((scholarship) => scholarship.id === "general-bursary")!.questions;
const validOptionValues: Record<string, Set<string>> = Object.fromEntries(generalBursaryQuestions.map((question) => [question.id, new Set(question.options.map((option) => option.value))]));
const filteredGeneralBursary = Object.fromEntries(Object.entries(generalBursaryRaw).filter(([questionId, value]) => value && value !== "unsure" && validOptionValues[questionId]?.has(value)));
check("the profileDefaults filter drops unsure filler (aid, fullTime) and keeps only definite, valid answers (need, residency)", filteredGeneralBursary.aid === undefined && filteredGeneralBursary.fullTime === undefined && filteredGeneralBursary.need === "yes" && filteredGeneralBursary.residency === "canadian");

const nonNursingProgram: ScholarshipContext = { ...emptyContext, hasProfile: true, program: "Biology" };
check("cnf-nursing-bursary auto-disqualifies a student in any concrete non-nursing program (Queen's onboarding has no Nursing option, so any real choice other than Other means they're not a nursing student)", deriveStaticAnswers(nonNursingProgram)["cnf-nursing-bursary"].nursing === "no");

const otherProgram: ScholarshipContext = { ...emptyContext, hasProfile: true, program: "Other" };
check("cnf-nursing-bursary stays unsure for \"Other\", since a real Queen's nursing student would have to pick Other (Nursing isn't in the onboarding list)", deriveStaticAnswers(otherProgram)["cnf-nursing-bursary"].nursing === "unsure");

const noProgram: ScholarshipContext = { ...emptyContext, hasProfile: true, program: "" };
check("cnf-nursing-bursary stays unsure when no program is set at all", deriveStaticAnswers(noProgram)["cnf-nursing-bursary"].nursing === "unsure");

check("every static \"Why we ask\" basis points at a real question and requirement line", scholarships.every((s) => s.questions.every((q) => staticQuestionBasis(s, q.id) === undefined || s.requirements.includes(staticQuestionBasis(s, q.id)!))));
check("all 37 hand-mapped static bases resolve (catches a renamed question id or out-of-range index)", scholarships.flatMap((s) => s.questions.filter((q) => staticQuestionBasis(s, q.id))).length === 37);
check("general-bursary need question cites the financial-need requirement", /financial need/i.test(staticQuestionBasis(scholarships.find((s) => s.id === "general-bursary")!, "need") ?? ""));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
