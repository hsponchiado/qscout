// Run with: npx tsx scripts/check-catalogue-checklist.mts
import {
  catalogueChecklist,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueConfidence,
  emptyContext,
  findQuickWins,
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

// findQuickWins: an award with a generic description (no detected signals) has
// an empty checklist (0 unknown items, well within the "at most 2" bar) and
// evaluates to "review" (no signals detected means no questions were generated,
// so catalogueEvaluation falls through to its "review" default) — a quick win.
const quickWinAward = makeAward("quick-win-award", "Please visit the official website for more information.");
check(
  "an award with an empty checklist and review status is a quick win",
  findQuickWins([quickWinAward], baseContext).some((award) => award.id === "quick-win-award")
);

// findQuickWins: an award whose audience is restricted to entering-undergrad
// students fails initiallyLooksEligible for baseContext (studyStage:
// "current-undergrad"), so catalogueEvaluation returns "not-eligible" —
// excluded regardless of its checklist.
const enteringOnlyAward: CatalogueAward = { ...makeAward("entering-only-award", "Please visit the official website for more information."), audience: "entering-undergrad" };
check(
  "an award restricted to entering-undergrad students is excluded when the context is a current-undergrad student",
  !findQuickWins([enteringOnlyAward], baseContext).some((award) => award.id === "entering-only-award")
);

// findQuickWins filters a mixed catalogue down to exactly the qualifying awards.
const mixedCatalogueResults = findQuickWins([quickWinAward, enteringOnlyAward], baseContext);
check("a mixed catalogue returns only the qualifying quick win", mixedCatalogueResults.length === 1 && mixedCatalogueResults[0].id === "quick-win-award");

// findQuickWins on an empty catalogue returns an empty list.
check("an empty catalogue returns an empty quick-wins list", findQuickWins([], baseContext).length === 0);

// findQuickWins: an award with MORE than 2 unknown items is excluded from quick-wins.
// Using emptyContext (no program, no year, etc.) with an award that triggers multiple
// signals produces 3 unknowns (year, impact, experience) — this proves the "<= 2" threshold
// actually excludes awards that don't meet it.
const tooManyUnknownsAward = makeAward("too-many-unknowns-award", "For Computing students entering their second or third year with demonstrated research or exchange experience and leadership qualities.");
const tooManyChecklistLength = catalogueChecklist(tooManyUnknownsAward, emptyContext).filter((item) => item.status === "unknown").length;
check(
  `an award with ${tooManyChecklistLength} unknown items is excluded from quick-wins (proves <> 2 threshold)`,
  tooManyChecklistLength > 2 && !findQuickWins([tooManyUnknownsAward], emptyContext).some((award) => award.id === "too-many-unknowns-award")
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
