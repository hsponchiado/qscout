// Run with: npx tsx scripts/check-eligibility-model.mts
// Regression checks for the four-status eligibility model in app/lib/catalogue-matching.ts.
import { catalogueEligibility, catalogueEvaluation, catalogueProfileDefaults, catalogueQuestions, emptyContext, findQuickWins, initiallyLooksEligible, type CatalogueAward, type ScholarshipContext } from "../app/lib/catalogue-matching.ts";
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

// Verbatim `details` of "Frank B. Lee Memorial Scholarship in Engineering" from the live catalogue
// (/api/scholarships, 2026-10-10). "academic excellence" sits inside the "on the basis of" clause,
// but "a cumulative GPA in the top 5%" after the recipient phrase is mandatory.
const frankLee = makeAward(
  "frank-lee",
  "Established in 2001 and revised in October 2013 by friends and family of Frank B. Lee, B.Sc. 1945 and awarded on the basis of academic excellence, creative and original thinking, proven leadership skills, and involvement in school or community activities to a student with a cumulative GPA in the top 5% of their class entering the third year of any engineering program in Smith Engineering. If, after all other consideration, two or more students are considered equivalent, and if applicable, financial need will be used as the deciding factor. Applicants are to submit a letter of application, resume, and two letters of reference to Smith Engineering by March 31. Selection will be made by the Operations Committee (Scholarships) in Smith Engineering, in consultation with the Office of the University Registrar, Financial Aid, and Awards if financial need is to be considered as a deciding factor."
);
const frankLeeProfile: ScholarshipContext = { ...emptyContext, hasProfile: true, year: "2", academicStanding: "unsure" };
const frankLeeModel = catalogueEligibility(frankLee, frankLeeProfile);
check("Frank B. Lee: a later mandatory GPA mention makes academic a requirement despite the basis clause", frankLeeModel.requirements.some((r) => r.signal === "academic"));
check("Frank B. Lee: a real profile with unsure standing does NOT produce a match", frankLeeModel.status !== "match" && catalogueEvaluation(frankLee, frankLeeProfile, {}).status !== "match");
check("Frank B. Lee: the financial-need tie-breaker is a preference, not a requirement", !frankLeeModel.requirements.some((r) => r.signal === "need"));

const renewableWithRequirement = makeAward("renewable-req", "A renewable award for Canadian citizens entering first year, renewable for three years provided students remain enrolled in full-time study.");
const renewableModel = catalogueEligibility(renewableWithRequirement, emptyContext);
check("a renewable-award sentence still carries its mandatory residency condition", renewableModel.requirements.some((r) => r.signal === "residency"));
check("...and its year condition", renewableModel.requirements.some((r) => r.signal === "year"));
check("...but the renewal clause's full-time wording is not an entry requirement", !renewableModel.requirements.some((r) => r.signal === "enrolment"));
const tribute = makeAward("tribute", "Awarded to students in any year. This award celebrates students who show leadership in the community.");
check("a tribute sentence ('This award celebrates ...') states no requirement", !catalogueEligibility(tribute, emptyContext).requirements.some((r) => r.signal === "impact"));

const donorBio = makeAward("donor", "Established by friends of Jane Doe, who is a member of the Board of Trustees. Awarded to students in any year.");
check("a donor bio ('who is a member of the Board') is not a membership requirement", !catalogueEligibility(donorBio, emptyContext).requirements.some((r) => r.signal === "membership"));
const singular = makeAward("singular", "Awarded to a student who is an active member of the Queen's Rowing Club.");
check("'a student who is an active member of X' is a membership requirement", catalogueQuestions(singular).find((q) => q.signal === "membership")?.label === "Are you an active member of the Queen's Rowing Club?");

const mclean = makeAward("mclean", "Awarded to an upper-year student in Smith Engineering who is actively involved on a student design team, with preference to students who are members of the Solar Team.");
check("membership after a preference marker is a preference, even when 'student' appears earlier", catalogueEligibility(mclean, emptyContext).preferences.some((p) => p.signal === "membership") && !catalogueEligibility(mclean, emptyContext).requirements.some((r) => r.signal === "membership"));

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
check("an award with nothing answered reports notAssessed", fresh.notAssessed && fresh.assessed === 0 && fresh.confirmed === 0 && fresh.total === 2);
const oneConfirmed = catalogueEligibility(dance, emptyContext, { "dance-membership": "yes" });
check("one confirmation: 1 of 2 confirmed, assessed ('any faculty or school' isn't a program requirement)", !oneConfirmed.notAssessed && oneConfirmed.confirmed === 1 && oneConfirmed.total === 2);
const empty = catalogueEligibility(makeAward("empty", "Please visit the official website for more information."), emptyContext);
check("an award with no detected requirements is not assessed and never a match", empty.notAssessed && empty.total === 0 && empty.status === "review");

// --- Profile confirms a requirement only on positive evidence (final review finding #1) ---
const probe: ScholarshipContext = { ...emptyContext, hasProfile: true, program: "Computing", year: "1", academicStanding: "good", financialNeed: "yes", residency: "canadian" };
const lawAward = makeAward("law", "Awarded to students in the Faculty of Law who have a minimum 85% average.");
check("probe: an unrecognised program (Faculty of Law) + numeric average is NOT a match", catalogueEvaluation(lawAward, probe, {}).status !== "match");
check("...program stays unanswered (no Computing keyword in the evidence)", catalogueEligibility(lawAward, probe).requirements.find((r) => r.signal === "program")?.status === "unanswered");
const topFive = makeAward("top5", "Awarded to undergraduate students in their third year with a cumulative GPA in the top 5% of their class.");
check("probe: 'GPA in the top 5%' with 'good' standing is NOT a match", catalogueEvaluation(topFive, probe, {}).status !== "match");
check("...year stays unanswered when no explicit year phrase agrees ('in their third year' isn't one)", catalogueEligibility(topFive, probe).requirements.find((r) => r.signal === "year")?.status !== "confirmed");
const gpa39 = makeAward("gpa39", "Awarded to a student with a minimum GPA of 3.9.");
check("probe: 'minimum GPA of 3.9' is NOT a match even for 'strong' standing", catalogueEvaluation(gpa39, probe, {}).status !== "match" && catalogueEvaluation(gpa39, { ...probe, academicStanding: "strong" }, {}).status !== "match");
check("positive: program confirmed when the student's own program keyword is in the evidence", catalogueEligibility(makeAward("cs", "Awarded to students enrolled in a computing program."), probe).requirements.find((r) => r.signal === "program")?.status === "confirmed");
check("positive: year confirmed by an agreeing explicit year phrase", catalogueEligibility(makeAward("yr", "Awarded to a student in second year."), { ...probe, year: "2" }).requirements.find((r) => r.signal === "year")?.status === "confirmed");
check("positive: generic 'academic excellence' confirmed only by 'strong' standing", catalogueEligibility(makeAward("ae", "Applicants must demonstrate academic excellence."), { ...probe, academicStanding: "strong" }).requirements.find((r) => r.signal === "academic")?.status === "confirmed"
  && catalogueEligibility(makeAward("ae", "Applicants must demonstrate academic excellence."), probe).requirements.find((r) => r.signal === "academic")?.status === "unanswered");
const crossListed = makeAward("cross", "Awarded to students in any year. The terms for this award are cross listed with Exchange and Bader College awards requiring an application .");
check("cross-listing sentence asks no experience question", !catalogueQuestions(crossListed).some((q) => q.signal === "experience"));
check("...but a real exchange condition still does", catalogueQuestions(makeAward("ex", "Awarded to students participating in an exchange program.")).some((q) => q.signal === "experience"));

const hasProgram = (details: string) => catalogueQuestions(makeAward("p", details)).some((q) => q.signal === "program");
check("donor bio ('a member of the Department of English') asks no program question", !hasProgram("Established in April 1988 by former students of the late Beatrice Bryce, Dean of Women and a member of the Department of English. Awarded on the basis of demonstrated financial need to students in any year of any Faculty or School at Queen's University."));
check("'any Faculty or School' is not a program restriction", !hasProgram("Awarded to a student in any faculty who has completed at least one year at Queen's."));
check("donor sentence that states the purpose still counts", hasProgram("Established in 2001 to assist students in the Faculty of Law."));
check("'the faculties of Law or Medicine' (plural) is a program restriction", hasProgram("Awarded to a Canadian graduate continuing as a post-graduate in any faculty or as an undergraduate in the faculties of Law or Medicine."));
check("'fourth year of the Civil Engineering program' is a program restriction", hasProgram("Awarded to a student entering the fourth year of the Civil Engineering program."));
check("'any program in Smith Engineering' still is", hasProgram("Awarded to a student in third or fourth year of any program in Smith Engineering."));
check("'any degree program' is not a program restriction", !hasProgram("Awarded on the basis of demonstrated financial need to students in any year of any degree program."));

// --- False strong matches: a named program must be the student's own; uncheckable conditions keep review ---
const statusFor = (details: string, program: string) => catalogueEvaluation(makeAward("fsm", details), { ...emptyContext, hasProfile: true, program, year: "3", residency: "canadian", academicStanding: "strong", financialNeed: "yes" }, {}).status;
const accenture = "Established by Accenture in May 2002 and awarded to a student entering fourth year in Smith Engineering.";
check("'entering fourth year in Smith Engineering' is not a match for a Computing student", statusFor(accenture, "Computing") !== "match");
check("...but is for an Engineering student", statusFor(accenture, "Engineering") === "match");
check("'a first year engineering student' names a program", hasProgram("Awarded to a first year engineering student who eased the rigors of first year."));
check("'second year of study in Chemical Engineering' names a program", hasProgram("Awarded to a male and a female who are Canadian and entering the second year of study in Chemical Engineering or Chemistry."));
const nursing = "This scholarship is awarded to a student entering the fourth year of the Bachelor of Nursing Science program.";
check("a Health Sciences student doesn't confirm a Nursing award", statusFor(nursing, "Health Sciences") !== "match");
const daveBlack = "Awarded annually to a student entering fourth year of the undergraduate Commerce program on the basis of entrepreneurial experience in the area of technology.";
check("an interest word ('technology') doesn't confirm a Commerce award for a Computing student", statusFor(daveBlack, "Computing") !== "match");
check("'Department of English'-style School of English isn't the English Literature program", statusFor("Awarded to a student who might not otherwise have the opportunity to study at the School of English.", "English Literature and Creative Writing") !== "match");
check("'graduates of the Pathways to Education Program' can't be checked, so never a match", statusFor("Awarded on the basis of demonstrated financial need to students entering first year of any first entry undergraduate degree program who are graduates of the Pathways to Education Program.", "Concurrent Education") !== "match");
check("'selected to attend Bader College' can't be checked", statusFor("Awarded on the basis of demonstrated financial need to students in any year who have been selected to attend Bader College.", "History") !== "match");
check("completed courses can't be checked", statusFor("Awarded to students in any year who have completed one or more courses in music composition.", "Drama and Music") !== "match");
check("Grade 12U courses are a course condition, not a program", !hasProgram("Awarded to a student entering the first year of any direct-entry undergraduate program for high standing on two or more Grade 12U Mathematics courses."));
check("'first in their family' is a first-generation identity requirement", catalogueQuestions(makeAward("fg", "Awarded to Ontario students in any year who are the first in their family to attend postsecondary education.")).some((q) => q.signal === "identity"));
check("'Ontario students' can't be checked", statusFor("Awarded on the basis of demonstrated financial need to Ontario students in any year.", "History") !== "match");
check("an open any-program bursary is still a match", statusFor("Awarded on the basis of demonstrated financial need to students in any year of any Faculty or School at Queen's University.", "History") === "match");

check("an essay topic ('theatre ... history') doesn't confirm a History student", statusFor("Awarded annually by the DAN School of Drama and Music to a student or students enrolled in the drama program judged to have submitted the best essay on any aspect of theatre or drama practice, history, criticism.", "History") !== "match");
check("the 'Engineering Physics' department name doesn't confirm an Engineering student for a Physics award", statusFor("Awarded on the basis of academic excellence to undergraduate students in any year of an Honours degree program with an academic plan in Physics, offered by the Department of Physics, Engineering Physics and Astronomy.", "Engineering") !== "match");
check("a required certificate can't be checked", statusFor("Awarded on the basis of demonstrated financial need to students enrolled in a Bachelor of Commerce degree program who are enrolled in the Certificate in Social Impact.", "Commerce") !== "match");
check("'including those in the graduating year' doesn't restrict the year", !catalogueQuestions(makeAward("stitt", "Open to all undergraduate students, including those in the graduating year.")).some((q) => q.signal === "year"));

// --- Open awards are never hidden by program words outside the requirement ---
const computingYr3: ScholarshipContext = { ...emptyContext, hasProfile: true, program: "Computing", year: "3", residency: "canadian" };
const visibleTo = (details: string, context = computingYr3, audience?: string) => initiallyLooksEligible({ ...makeAward("vis", details), ...(audience ? { audience } : {}) } as CatalogueAward, context);
check("a program in the donor bio or a preference doesn't hide an open bursary", visibleTo("Established by friends in memory of a Physical and Health Education student. Awarded on the basis of demonstrated financial need to students in any year of any Faculty or School at Queen's University. Preference will be given to students enrolled in a Bachelor of Commerce degree program."));
check("'science, medicine or other Faculty' doesn't hide the award", visibleTo("Awarded to a student in an upper year of science, medicine or other Faculty who has shown leadership."));
check("a selection-committee sentence doesn't hide the award", visibleTo("Awarded to students in any year of any Faculty or School. Selection will be made by the Faculty of Arts and Science Awards Committee based upon nomination from the Department of Biology."));
check("an application-instructions sentence doesn't hide the award", visibleTo("Awarded to an undergraduate student studying conservation science or natural history at the QUBS. Application by letter should be made to the Head of the Department of Biology by March 31."));
check("'students in any year' beats an entering-undergrad page tag", visibleTo("Awarded on the basis of demonstrated financial need to students in any year of any Faculty or School at Queen's University.", computingYr3, "entering-undergrad"));
check("a real program restriction still hides the award from other programs", !visibleTo("Awarded to a student entering the fourth year of the Civil Engineering program.", { ...computingYr3, year: "3" }) && visibleTo("Awarded to a student entering the fourth year of the Civil Engineering program.", { ...computingYr3, program: "Engineering" }));
check("a pointer row ('Commerce awards') shows only to that program", !visibleTo("Commerce awards") && visibleTo("Commerce awards", { ...computingYr3, program: "Commerce" }) && visibleTo("Arts & Science awards"));
check("'students enrolled in the Faculty of Education' is a program restriction", !visibleTo("Fellowships are awarded to students enrolled in the Faculty of Education."));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
