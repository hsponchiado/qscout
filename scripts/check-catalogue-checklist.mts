// Run with: npx tsx scripts/check-catalogue-checklist.mts
import {
  catalogueChecklist,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueConfidence,
  emptyContext,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "../app/lib/catalogue-matching.ts";

function makeAward(id: string, details: string): CatalogueAward {
  return { id, section: "Open to All Students", title: `Award ${id}`, details, sourceUrl: "https://example.com", sourceLabel: "Test source", applicationRequired: true };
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

const baseContext: ScholarshipContext = { ...emptyContext, program: "Computing", year: "3", residency: "canadian", academicStanding: "strong", financialNeed: "yes" };

// A signal whose text is detected and whose profile field matches -> met.
const residencyAward = makeAward("residency-award", "Applicants must be Canadian citizens or permanent residents currently completing an undergraduate degree.");
const residencyChecklist = catalogueChecklist(residencyAward, baseContext);
check(
  "residency signal detected and resolved to met",
  residencyChecklist.find((item) => item.signal === "residency")?.status === "met"
);

// A signal whose profile field is "unsure" -> flagged.
const unsureResidencyContext: ScholarshipContext = { ...baseContext, residency: "unsure" };
const unsureResidencyChecklist = catalogueChecklist(residencyAward, unsureResidencyContext);
check(
  "unsure residency resolves to flagged",
  unsureResidencyChecklist.find((item) => item.signal === "residency")?.status === "flagged"
);

// A signal with no profile field (impact) and no manual answer -> unknown.
const impactAward = makeAward("impact-award", "Applicants must demonstrate leadership and community involvement in their application.");
const impactChecklist = catalogueChecklist(impactAward, baseContext);
check(
  "impact signal with no profile field is unknown",
  impactChecklist.find((item) => item.signal === "impact")?.status === "unknown"
);

// A manual "yes" answer resolves an otherwise-unknown signal to met.
const yesAnswers = { "impact-award-impact": "yes" };
const impactChecklistYes = catalogueChecklist(impactAward, baseContext, yesAnswers);
check(
  "manual yes answer resolves impact to met",
  impactChecklistYes.find((item) => item.signal === "impact")?.status === "met"
);

// A manual "unsure" answer resolves an otherwise-unknown signal to flagged.
const unsureAnswers = { "impact-award-impact": "unsure" };
const impactChecklistUnsure = catalogueChecklist(impactAward, baseContext, unsureAnswers);
check(
  "manual unsure answer resolves impact to flagged",
  impactChecklistUnsure.find((item) => item.signal === "impact")?.status === "flagged"
);

// An award with zero detected signals -> empty checklist, null score.
const sparseAward = makeAward("sparse-award", "Please visit the official website for more information.");
const sparseChecklist = catalogueChecklist(sparseAward, baseContext);
check("sparse award has an empty checklist", sparseChecklist.length === 0);
check("empty checklist has a null match score", catalogueMatchScore(sparseChecklist) === null);

// catalogueMatchScore excludes unknown items from the denominator.
const mixedChecklist: ChecklistItem[] = [
  { signal: "a", label: "a", status: "met", evidence: "" },
  { signal: "b", label: "b", status: "met", evidence: "" },
  { signal: "c", label: "c", status: "flagged", evidence: "" },
  { signal: "d", label: "d", status: "unknown", evidence: "" },
  { signal: "e", label: "e", status: "unknown", evidence: "" },
];
check(
  "match score excludes unknown items from the denominator (2 met of 3 known = 67%)",
  catalogueMatchScore(mixedChecklist) === 67
);

// catalogueConfidence crosses each threshold correctly.
const allUnknownChecklist: ChecklistItem[] = [{ signal: "a", label: "a", status: "unknown", evidence: "" }];
check("an all-unknown checklist has low confidence", catalogueConfidence(allUnknownChecklist) === "low");

const allResolvedChecklist: ChecklistItem[] = [
  { signal: "a", label: "a", status: "met", evidence: "" },
  { signal: "b", label: "b", status: "flagged", evidence: "" },
];
check("an all-resolved checklist has high confidence", catalogueConfidence(allResolvedChecklist) === "high");

// The checklist's core safety invariant depends on catalogueEvaluation flipping
// an award to not-eligible on any "no" answer, so the checklist function itself
// never has to represent a hard "doesn't meet" state. Pin that contract here.
const noAnswerAward = makeAward("no-answer-award", "Applicants must be Canadian citizens or permanent residents currently completing an undergraduate degree.");
const noAnswers = { "no-answer-award-residency": "no" };
check(
  "a \"no\" answer flips catalogueEvaluation to not-eligible (the invariant catalogueChecklist's design depends on)",
  catalogueEvaluation(noAnswerAward, baseContext, noAnswers).status === "not-eligible"
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
