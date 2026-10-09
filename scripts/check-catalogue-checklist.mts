// Run with: npx tsx scripts/check-catalogue-checklist.mts
import {
  catalogueChecklist,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueConfidence,
  emptyContext,
  findQuickWins,
  initiallyLooksEligible,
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

const baseContext: ScholarshipContext = { ...emptyContext, hasProfile: true, program: "Computing", year: "3", residency: "canadian", academicStanding: "strong", financialNeed: "yes" };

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
// an empty checklist and evaluates to "review" (no signals detected means no
// questions were generated, so catalogueEvaluation falls through to its "review"
// default) — but with zero catalogueQuestions there's nothing for a student to
// actually answer at /eligibility, so it's excluded rather than a quick win.
const quickWinAward = makeAward("quick-win-award", "Please visit the official website for more information.");
check(
  "an award with zero generated questions is excluded even though its status is review",
  !findQuickWins([quickWinAward], baseContext).some((award) => award.id === "quick-win-award")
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
// impactAward (defined above) has one genuinely unresolved "unknown" signal under
// baseContext and a real generated question, so it's a genuine quick win.
const mixedCatalogueResults = findQuickWins([impactAward, enteringOnlyAward], baseContext);
check("a mixed catalogue returns only the qualifying quick win", mixedCatalogueResults.length === 1 && mixedCatalogueResults[0].id === "impact-award");

// findQuickWins on an empty catalogue returns an empty list.
check("an empty catalogue returns an empty quick-wins list", findQuickWins([], baseContext).length === 0);

// findQuickWins: an award with MORE than 2 unknown items is excluded from quick-wins.
// Using emptyContext (no program, no year, etc.) with an award that triggers multiple
// signals produces 3 unknowns (year, impact, experience) — this proves the "<= 2" threshold
// actually excludes awards that don't meet it.
const tooManyUnknownsAward = makeAward("too-many-unknowns-award", "For Computing students entering their second or third year with demonstrated research or exchange experience and leadership qualities.");
const tooManyChecklistLength = catalogueChecklist(tooManyUnknownsAward, emptyContext).filter((item) => item.status === "unknown").length;
check(
  `an award with ${tooManyChecklistLength} unknown items is excluded from quick-wins (proves the <= 2 threshold)`,
  tooManyChecklistLength > 2 && !findQuickWins([tooManyUnknownsAward], emptyContext).some((award) => award.id === "too-many-unknowns-award")
);

// findQuickWins regression test for the bug this fix wave addresses: with a COMPLETE
// profile (baseContext: program, year, residency, academicStanding, financialNeed all
// set), most signals resolve to "met", so the OLD "unknown"-only count could never see
// more than 2 unresolved items (only "impact"/"experience" have no profile field and
// stay "unknown") — meaning the old <= 2 filter removed nothing for a student who'd
// finished onboarding. This award has 3 genuinely unresolved signals under baseContext
// specifically: "impact" and "experience" stay "unknown" (no profile field covers
// them), and "residency" resolves to "flagged" (its international-student wording
// doesn't match baseContext's residency: "canadian"). The old predicate would have
// wrongly counted only 2 (the two "unknown" ones, ignoring the "flagged" one) and
// included this award; the new "unresolved" (unknown OR flagged) count correctly
// counts all 3 and excludes it.
const stillNeedsWorkAward = makeAward(
  "still-needs-work-award",
  "Open to Computing students or international students with a valid study permit who demonstrate leadership and have research experience."
);
const stillNeedsWorkChecklist = catalogueChecklist(stillNeedsWorkAward, baseContext);
check(
  "a complete-profile (baseContext) award with 3 unresolved signals (1 flagged + 2 unknown) is correctly excluded from quick-wins",
  stillNeedsWorkChecklist.filter((item) => item.status !== "met").length === 3 &&
    !findQuickWins([stillNeedsWorkAward], baseContext).some((award) => award.id === "still-needs-work-award")
);

// New signal: a student who selected the matching eligibility group resolves
// the identity signal to "met".
const indigenousIdentityAward = makeAward("indigenous-identity-award", "This bursary is limited to Indigenous students entering first year in any faculty.");
const metIdentityContext: ScholarshipContext = { ...baseContext, eligibilityGroups: ["Indigenous student"] };
const metIdentityChecklist = catalogueChecklist(indigenousIdentityAward, metIdentityContext);
check(
  "identity signal met when the student selected the matching group",
  metIdentityChecklist.find((item) => item.signal === "identity")?.status === "met"
);

// A student who selected a DIFFERENT eligibility group (not the one this
// award names) resolves the identity signal to "flagged", never a hard
// rejection.
const flaggedIdentityContext: ScholarshipContext = { ...baseContext, eligibilityGroups: ["Varsity athlete"] };
const flaggedIdentityChecklist = catalogueChecklist(indigenousIdentityAward, flaggedIdentityContext);
check(
  "identity signal flagged when the student selected a different group",
  flaggedIdentityChecklist.find((item) => item.signal === "identity")?.status === "flagged"
);

// A student who hasn't selected any eligibility group resolves the identity
// signal to "unknown" (never a hard rejection, never a silent match).
const unknownIdentityContext: ScholarshipContext = { ...baseContext, eligibilityGroups: [] };
const unknownIdentityChecklist = catalogueChecklist(indigenousIdentityAward, unknownIdentityContext);
check(
  "identity signal unknown when the student selected no eligibility groups",
  unknownIdentityChecklist.find((item) => item.signal === "identity")?.status === "unknown"
);

// A sentence naming multiple identity categories resolves to "met" if the
// student matches ANY of the categories it names, not just the first one.
const multiIdentityAward = makeAward(
  "multi-identity-award",
  "Open to students who self-identify as Indigenous, Black Canadians or Visible Minority/Racialized students."
);
const multiMetContext: ScholarshipContext = { ...baseContext, eligibilityGroups: ["Black or racialized student"] };
const multiMetChecklist = catalogueChecklist(multiIdentityAward, multiMetContext);
check(
  "identity signal met on a multi-category sentence when the student matches any named category",
  multiMetChecklist.find((item) => item.signal === "identity")?.status === "met"
);

// "Visible minority" wording with no co-occurring "black"/"racialized"/"african"/
// "caribbean" keyword must still resolve to "met" for a student who selected
// "Black or racialized student" — proves eligibilityGroupSignals recognizes
// "visible minority" on its own, not just alongside those other keywords.
const visibleMinorityAward = makeAward("visible-minority-award", "This award is open to visible minority students in any faculty.");
const visibleMinorityContext: ScholarshipContext = { ...baseContext, eligibilityGroups: ["Black or racialized student"] };
const visibleMinorityChecklist = catalogueChecklist(visibleMinorityAward, visibleMinorityContext);
check(
  "identity signal met on isolated 'visible minority' wording (no co-occurring black/racialized/african/caribbean keyword)",
  visibleMinorityChecklist.find((item) => item.signal === "identity")?.status === "met"
);

// A donor surname that merely contains the substring "black" (e.g. "Blackburn")
// must NOT be treated as a match for "Black or racialized student" — the keyword
// test must be word-boundary anchored, not a bare substring match. The award
// itself names Indigenous eligibility, not Black/racialized, so a student who
// selected "Black or racialized student" (not "Indigenous student") must get
// anything other than "met".
const blackburnAward = makeAward("blackburn-award", "The Blackburn family bursary is open to Indigenous students in any faculty.");
const blackburnContext: ScholarshipContext = { ...baseContext, eligibilityGroups: ["Black or racialized student"] };
const blackburnChecklist = catalogueChecklist(blackburnAward, blackburnContext);
check(
  "identity signal is NOT met on a donor surname substring match ('Blackburn' must not match keyword 'black')",
  blackburnChecklist.find((item) => item.signal === "identity")?.status !== "met"
);

// The identity signal's only path to hard-rejecting an award is the same generic
// "no" answer flip every other signal uses — never signal inference alone. Mirrors
// the existing residency "no answer" invariant test above.
const identityNoAnswerAward = makeAward("identity-no-answer-award", "This bursary is limited to Indigenous students entering first year in any faculty.");
const identityNoAnswers = { "identity-no-answer-award-identity": "no" };
check(
  "a \"no\" answer to the identity question flips catalogueEvaluation to not-eligible (identity data can only hard-reject via the student's own explicit answer, never via signal inference alone)",
  catalogueEvaluation(identityNoAnswerAward, baseContext, identityNoAnswers).status === "not-eligible"
);

// Regression case (live catalogue, Mining Engineering Scholarship): "entering the
// fourth year" means the student is currently in year 3, about to start year 4 -
// not that their current year label is literally "fourth". A year-3 student must
// now look eligible; a year-4 student (already past the transition) must not.
const miningEngineeringAward = makeAward(
  "mining-engineering-scholarship",
  "Established in May 2007 by Bill James, LL.D 1990, and awarded on the basis of academic excellence and demonstrated leadership qualities to a student entering the fourth year of the Mining Engineering program in Smith Engineering. Students should apply by letter, with a resume, to the Robert M. Buchan Department of Mining Engineering by March 31."
);
check(
  "entering the fourth year: a year-3 student (about to enter year 4) now looks eligible",
  initiallyLooksEligible(miningEngineeringAward, { ...emptyContext, hasProfile: true, year: "3" })
);
check(
  "entering the fourth year: a year-4 student (already in year 4) no longer looks eligible",
  !initiallyLooksEligible(miningEngineeringAward, { ...emptyContext, hasProfile: true, year: "4" })
);

// Regression case (live catalogue, Ontario Professional Engineers Foundation for
// Education Scholarships): this award says "entering the first year" but is
// published on the general current-students catalogue page, so it never gets the
// audience: "entering-undergrad" tag some other admission-only sources get. There
// is no "year 0" to shift to for "entering first year" - it must check studyStage
// instead of year.
const ontarioEngineersAward = makeAward(
  "ontario-professional-engineers-foundation-for-education-scholarships",
  "Ontario Professional Engineers Foundation for Education Admission Scholarships: Established by the Ontario Professional Engineers Foundation for Education and last revised in November 2021. Awarded on the basis of academic excellence, demonstrated leadership ability, and participation in extra-curricular activities to students entering the first year of a Bachelor of Applied Science degree program in Smith Engineering that is accredited by the CEAB."
);
check(
  "entering the first year: an entering-undergrad student (year '1') looks eligible",
  initiallyLooksEligible(ontarioEngineersAward, { ...emptyContext, hasProfile: true, studyStage: "entering-undergrad", year: "1" })
);
check(
  "entering the first year: a current-undergrad year-1 student no longer looks eligible (fixes the false positive)",
  !initiallyLooksEligible(ontarioEngineersAward, { ...emptyContext, hasProfile: true, studyStage: "current-undergrad", year: "1" })
);

// Same award, tested through catalogueChecklist/resolveYear (the second call site)
// to prove studyStage is threaded through there too, not just initiallyLooksEligible.
const ontarioEngineersEnteringContext: ScholarshipContext = { ...baseContext, studyStage: "entering-undergrad", year: "1" };
const ontarioEngineersEnteringChecklist = catalogueChecklist(ontarioEngineersAward, ontarioEngineersEnteringContext);
check(
  "resolveYear via catalogueChecklist: entering-undergrad studyStage resolves the year signal to met",
  ontarioEngineersEnteringChecklist.find((item) => item.signal === "year")?.status === "met"
);
const ontarioEngineersCurrentContext: ScholarshipContext = { ...baseContext, studyStage: "current-undergrad", year: "1" };
const ontarioEngineersCurrentChecklist = catalogueChecklist(ontarioEngineersAward, ontarioEngineersCurrentContext);
check(
  "resolveYear via catalogueChecklist: current-undergrad year-1 student resolves the year signal to flagged, not met",
  ontarioEngineersCurrentChecklist.find((item) => item.signal === "year")?.status === "flagged"
);

// Regression case (live catalogue, Walter Thumm Memorial Scholarship in Physics):
// "beyond the second year" means the student has progressed past year 2 (year 3
// or 4), not that their current year label is literally "second". Years 3 and 4
// must now look eligible; year 2 (not yet past it) must not.
const walterThummAward = makeAward(
  "walter-thumm-memorial-scholarship-in-physics",
  "Established by his family and friends in memory of Walter Thumm, Professor at Queen's until his death in 1977. By his understanding and enjoyment of physics, by his writing, and by his own example, he inspired countless students and teachers of physics. Awarded on the recommendation of the Physics Department to a student beyond the second year who has indicated his/her intention of pursuing a career in teaching physics, preferably at the high school level, and who has a strong aptitude in physics as well as a demonstrated commitment to teaching. Applications should be made prior to 31 March to the Department of Physics, Engineering Physics and Astronomy."
);
check(
  "beyond the second year: a year-3 student now looks eligible",
  initiallyLooksEligible(walterThummAward, { ...emptyContext, hasProfile: true, year: "3" })
);
check(
  "beyond the second year: a year-4 student now looks eligible",
  initiallyLooksEligible(walterThummAward, { ...emptyContext, hasProfile: true, year: "4" })
);
check(
  "beyond the second year: a year-2 student no longer looks eligible (fixes the previous false positive)",
  !initiallyLooksEligible(walterThummAward, { ...emptyContext, hasProfile: true, year: "2" })
);

// Unchanged-behavior control (live catalogue, Mark Pettit Memorial Prize): "in the
// third year" must keep matching the student's literal current year - the "in"
// branch is not touched by this fix.
const markPettitAward = makeAward(
  "mark-pettit-memorial-prize",
  "Established in April 2002 by friends and family in memory of Mark Pettit, B.Sc. (Mechanical Engineering) 2000. Awarded annually to a student in the third year of the Mechanical Engineering program in Smith Engineering who has applied and been accepted into the Queen's Undergraduate Internship Program (QUIP). The candidate should demonstrate an enthusiasm for engineering and a proven record of helping his/her classmates, as well as a solid academic record. Nomination forms are available from the Department of Mechanical Engineering and must be submitted to the Department by 15 April. Selection of the candidate is made by the Head of the Department of Mechanical Engineering in consultation with faculty and students."
);
check(
  "in the third year: a year-3 student still looks eligible (unchanged)",
  initiallyLooksEligible(markPettitAward, { ...emptyContext, hasProfile: true, year: "3" })
);
check(
  "in the third year: a year-2 student still does not look eligible (unchanged)",
  !initiallyLooksEligible(markPettitAward, { ...emptyContext, hasProfile: true, year: "2" })
);

// Regression case (live catalogue, Sandra Rose Onstein award): "entering second
// year" (n=2, n > 1) must NOT match a student who is still entering-undergrad -
// that student hasn't even started year 1 yet, let alone being about to start
// year 2. Onboarding's required year field means an entering-undergrad student
// naturally has year "1", so without a studyStage guard on every "entering"
// shift (not just n===1), yearNumber === n - 1 (1 === 1) would wrongly match.
const sandraRoseOnsteinAward = makeAward(
  "sandra-rose-onstein-award",
  "Awarded to students entering second year of any undergraduate degree program."
);
check(
  "entering second year: an entering-undergrad student (year '1', hasn't started year 1) no longer looks eligible",
  !initiallyLooksEligible(sandraRoseOnsteinAward, { ...emptyContext, hasProfile: true, studyStage: "entering-undergrad", year: "1" })
);
check(
  "entering second year: a current-undergrad year-1 student (genuinely about to start year 2) still looks eligible",
  initiallyLooksEligible(sandraRoseOnsteinAward, { ...emptyContext, hasProfile: true, studyStage: "current-undergrad", year: "1" })
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
