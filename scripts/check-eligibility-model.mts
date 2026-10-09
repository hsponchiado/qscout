// Run with: npx tsx scripts/check-eligibility-model.mts
// Regression checks for the four-status eligibility model in app/lib/catalogue-matching.ts.
import { catalogueEligibility, catalogueEvaluation, catalogueProfileDefaults, catalogueQuestions, emptyContext, findQuickWins, type CatalogueAward, type ScholarshipContext } from "../app/lib/catalogue-matching.ts";
import { deriveStaticAnswers } from "../app/lib/scholarships-data.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures += 1; console.error(`FAIL: ${name}`); }
}

function makeAward(id: string, details: string): CatalogueAward {
  return { id, section: "Open to All Students", title: `Award ${id}`, details, sourceUrl: "https://example.com", sourceLabel: "Test source", applicationRequired: true };
}

// Verbatim `details` of "Dance Club Award" from the live catalogue (/api/scholarships, 2026-10-09).
const dance = makeAward(
  "dance",
  "Established in February 2015 by the Queen's Dance Club and awarded on the basis of satisfactory academic standing to full-time students in any year of any faculty or school, who are participating members of the Queen's Dance Club. This award celebrates students who are using their dancing talent and expertise to make a difference in the lives of fellow dance club members and increasing the exposure of the Queen's Dance Club on campus and in the community. Awarded to students who are positive ambassadors for the Queen's Dance Club on the basis of proven leadership skills, effective teamwork, and a demonstrated commitment to mentoring. Applicants are to submit a letter of application, resume (including past experience), and a letter of reference to the Office of the University Registrar, Financial Aid and Awards by 1 February. To apply please submit an Awards with Separate Application form."
);
const profile: ScholarshipContext = { ...emptyContext, hasProfile: true, program: "Computing", year: "2", residency: "canadian", academicStanding: "strong", financialNeed: "yes" };

// --- Dance Club: membership and full-time are mandatory ---
const danceSignals = catalogueEligibility(dance, emptyContext).requirements.map((r) => r.signal);
check("Dance Club: membership is a mandatory requirement", danceSignals.includes("membership"));
check("Dance Club: full-time enrolment is a mandatory requirement", danceSignals.includes("enrolment"));
const membershipQuestion = catalogueQuestions(dance).find((q) => q.signal === "membership");
check("Dance Club: membership question names the organization from the text", membershipQuestion?.label === "Are you a participating member of the Queen's Dance Club?");

const broadYes = Object.fromEntries(["program", "year", "academic", "impact", "need", "residency", "experience", "identity"].map((signal) => [`dance-${signal}`, "yes"]));
check("Dance Club: broad yes answers without membership/full-time are NOT a match", catalogueEvaluation(dance, profile, broadYes).status !== "match");
check("Dance Club: ...they stay in review", catalogueEvaluation(dance, profile, broadYes).status === "review");
const allConfirmed = { ...broadYes, "dance-membership": "yes", "dance-enrolment": "yes" };
check("Dance Club: confirming membership and full-time makes it a match", catalogueEvaluation(dance, profile, allConfirmed).status === "match");
check("Dance Club: signed-out (no profile) with every question answered yes is a match too", catalogueEvaluation(dance, emptyContext, allConfirmed).status === "match");

// --- Preferences and context sentences never gate ---
const dancePreferences = catalogueEligibility(dance, emptyContext).preferences.map((p) => p.signal);
check("Dance Club: 'on the basis of satisfactory academic standing' is a selection preference", dancePreferences.includes("academic") && !danceSignals.includes("academic"));
check("Dance Club: 'on the basis of proven leadership' is a selection preference", dancePreferences.includes("impact") && !danceSignals.includes("impact"));
const preferenceOnly = makeAward("pref", "Awarded to students in any year. Preference will be given to Indigenous students.");
const preferenceModel = catalogueEligibility(preferenceOnly, emptyContext);
check("a 'Preference will be given' sentence is not a requirement", !preferenceModel.requirements.some((r) => r.signal === "identity"));
check("...it is reported as a preference instead", preferenceModel.preferences.some((p) => p.signal === "identity"));
const renewal = makeAward("renewal", "Awarded to students entering first year. The award is renewable for three subsequent years provided students remain enrolled in full-time study.");
check("a renewal condition ('remain enrolled in full-time study') is not an entry requirement", !catalogueEligibility(renewal, emptyContext).requirements.some((r) => r.signal === "enrolment"));
const materials = makeAward("materials", "Applicants must submit an essay and a portfolio.");
check("application materials (essay, portfolio) never become eligibility requirements", catalogueEligibility(materials, emptyContext).requirements.length === 0);

// --- Missing profile resolves nothing ---
const residencyAward = makeAward("residency", "Applicants must be Canadian citizens or permanent residents.");
check("no profile: catalogueProfileDefaults resolves nothing", Object.keys(catalogueProfileDefaults(residencyAward, emptyContext)).length === 0);
check("no profile flag: placeholder residency is still not read as a fact", Object.keys(catalogueProfileDefaults(residencyAward, { ...emptyContext, residency: "canadian" })).length === 0);
check("real profile: the same residency resolves to yes (control)", catalogueProfileDefaults(residencyAward, { ...emptyContext, hasProfile: true, residency: "canadian" })["residency-residency"] === "yes");
check("no profile: the requirement stays unanswered, not confirmed", catalogueEligibility(residencyAward, emptyContext).requirements[0]?.status === "unanswered");
check("no profile: deriveStaticAnswers leaves every static answer unsure", Object.values(deriveStaticAnswers(emptyContext)).every((fields) => Object.values(fields).every((value) => value === "unsure")));
const graduateAward = makeAward("grad", "Awarded to a graduate student in a master's program.");
check("no profile: an award is never hard-rejected on placeholder profile values", catalogueEvaluation(graduateAward, emptyContext, {}).status !== "not-eligible");

// --- Partial answers, exclusions, cannot-assess ---
check("partial answers (membership only) stay review", catalogueEvaluation(dance, emptyContext, { "dance-membership": "yes" }).status === "review");
check("'I'm not sure' stays review and the requirement stays unanswered", catalogueEligibility(dance, emptyContext, { ...allConfirmed, "dance-membership": "unsure" }).status === "review");
const excluded = catalogueEligibility(dance, emptyContext, { "dance-membership": "no" });
check("a 'no' to a mandatory requirement makes the award not eligible", excluded.status === "not-eligible" && catalogueEvaluation(dance, emptyContext, { "dance-membership": "no" }).status === "not-eligible");
check("...and that requirement is marked unmet", excluded.requirements.find((r) => r.signal === "membership")?.status === "unmet");
check("a 'no' to a preference-only question no longer excludes the award", catalogueEvaluation(dance, emptyContext, { ...allConfirmed, "dance-academic": "no" }).status === "match");
const kingston = makeAward("kingston", "Awarded on the basis of demonstrated financial need to students entering the first year of any first entry undergraduate degree program. The recipients must be graduates of a secondary school in one of the counties of either Lennox and Addington, Frontenac, Leeds and Grenville, or Prince Edward.");
const kingstonModel = catalogueEligibility(kingston, emptyContext, { "kingston-need": "yes", "kingston-year": "yes" });
check("a secondary-school origin condition is cannot-assess with no question", kingstonModel.requirements.some((r) => r.signal === "origin" && r.status === "cannot-assess" && !r.questionId));
check("a cannot-assess requirement keeps the award in review even with every question answered yes", kingstonModel.status === "review");
check("a cannot-assess award is never a quick win", !findQuickWins([kingston], emptyContext).length);

// --- Counts: "N of M requirements confirmed" / "Not assessed yet" ---
const fresh = catalogueEligibility(dance, emptyContext);
check("an award with nothing answered reports notAssessed", fresh.notAssessed && fresh.assessed === 0 && fresh.confirmed === 0 && fresh.total === 3);
const oneConfirmed = catalogueEligibility(dance, emptyContext, { "dance-membership": "yes" });
check("one confirmation: 1 of 3 confirmed, assessed", !oneConfirmed.notAssessed && oneConfirmed.confirmed === 1 && oneConfirmed.total === 3);
const empty = catalogueEligibility(makeAward("empty", "Please visit the official website for more information."), emptyContext);
check("an award with no detected requirements is not assessed and never a match", empty.notAssessed && empty.total === 0 && empty.status === "review");

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
