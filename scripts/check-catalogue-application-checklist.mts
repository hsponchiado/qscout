import { catalogueApplicationChecklist, type CatalogueAward } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

function award(details: string): CatalogueAward {
  return {
    id: "test-award",
    section: "Test Section",
    title: "Test Award",
    details,
    sourceUrl: "https://example.com",
    sourceLabel: "Test source",
    applicationRequired: true,
  };
}

// Each rule fires on real matching text and quotes the matching sentence.
const transcriptAward = award("Applicants must submit an official transcript. The deadline is March 1.");
const transcriptItems = catalogueApplicationChecklist(transcriptAward);
check("transcript rule fires on matching text", transcriptItems.some((item) => item.id === "transcript"));
check(
  "transcript item quotes the actual matching sentence as evidence",
  transcriptItems.find((item) => item.id === "transcript")?.evidence === "Applicants must submit an official transcript."
);

const referenceAward = award("Two letters of reference are required from academic staff.");
check("reference rule fires on 'letters of reference'", catalogueApplicationChecklist(referenceAward).some((item) => item.id === "reference"));

const recommendationAward = award("A recommendation letter from your supervisor is required.");
check("reference rule also fires on 'recommendation letter'", catalogueApplicationChecklist(recommendationAward).some((item) => item.id === "reference"));

const essayAward = award("Submit a 500-word personal statement describing your goals.");
check("statement rule fires on 'personal statement'", catalogueApplicationChecklist(essayAward).some((item) => item.id === "statement"));

const resumeAward = award("Include a current resume with your application.");
check("resume rule fires on 'resume'", catalogueApplicationChecklist(resumeAward).some((item) => item.id === "resume"));

const enrolmentAward = award("Proof of enrolment is required at the time of application.");
check("proof-of-enrollment rule fires on 'proof of enrolment'", catalogueApplicationChecklist(enrolmentAward).some((item) => item.id === "proof-of-enrollment"));

const solusAward = award("Apply through the Financial Aid and Awards Profile in SOLUS.");
check("financial-aid-profile rule fires", catalogueApplicationChecklist(solusAward).some((item) => item.id === "financial-aid-profile"));

const nominationAward = award("Candidates are nominated by their home department; there is no self-application.");
check("nomination rule fires on 'nominated'", catalogueApplicationChecklist(nominationAward).some((item) => item.id === "nomination"));

const portfolioAward = award("A portfolio of creative work must accompany the application.");
check("portfolio rule fires", catalogueApplicationChecklist(portfolioAward).some((item) => item.id === "portfolio"));

const separateApplicationAward = award("A separate application form is available from the faculty office.");
check("separate-application rule fires", catalogueApplicationChecklist(separateApplicationAward).some((item) => item.id === "separate-application"));

const interviewAward = award("Shortlisted candidates will be invited to an interview.");
check("interview rule fires", catalogueApplicationChecklist(interviewAward).some((item) => item.id === "interview"));

// Plural forms: several rules previously anchored a singular-only phrase.
const pluralInterviewAward = award("Shortlisted applicants will be invited to an interview.");
check("interview rule fires on 'invited to an interview' (singular, sanity check)", catalogueApplicationChecklist(pluralInterviewAward).some((item) => item.id === "interview"));
const pluralInterviewsAward = award("Two interviews will be scheduled with shortlisted applicants.");
check("interview rule fires on plural 'interviews'", catalogueApplicationChecklist(pluralInterviewsAward).some((item) => item.id === "interview"));
const pluralFormsAward = award("Application forms are available online through the department office.");
check("separate-application rule fires on plural 'application forms'", catalogueApplicationChecklist(pluralFormsAward).some((item) => item.id === "separate-application"));

// recipients-of-a-perk sentences must not fire the interview rule.
const recipientInterviewAward = award("Recipients will be invited to an interview for a summer position.");
check(
  "interview rule does NOT fire on a sentence describing a post-award perk for recipients",
  !catalogueApplicationChecklist(recipientInterviewAward).some((item) => item.id === "interview")
);
const applicantInterviewAward = award("Shortlisted applicants will be invited to an interview.");
check(
  "interview rule still fires when the sentence describes applicants, not recipients",
  catalogueApplicationChecklist(applicantInterviewAward).some((item) => item.id === "interview")
);

// New application-letter rule.
const applicationLetterAward = award("Submit a letter of application by the deadline.");
check("application-letter rule fires on 'letter of application'", catalogueApplicationChecklist(applicationLetterAward).some((item) => item.id === "application-letter"));

// Word-boundary anchoring: must not fire on a substring match inside an unrelated word.
const substringTrapAward = award("This award was established by the Interviewski family foundation.");
check(
  "interview rule does NOT fire on a substring match inside an unrelated word ('Interviewski')",
  !catalogueApplicationChecklist(substringTrapAward).some((item) => item.id === "interview")
);

// Honest empty state: no recognized material mentioned anywhere. Deliberately avoids every
// keyword above, including as a substring of a negated phrase (e.g. do NOT use wording like
// "no separate application is needed" here -- it still contains the literal substring
// "separate application" and would incorrectly fire that rule, since this extraction is
// keyword-presence-only and can't distinguish negation, per the spec's documented Edge Cases).
const noMaterialsAward = award("This award is granted automatically to eligible students based on their admission average alone.");
check(
  "an award mentioning no recognized material returns an empty array, not a fabricated default",
  catalogueApplicationChecklist(noMaterialsAward).length === 0
);

// Multiple materials in one award, all correctly identified.
const multiAward = award("Submit a transcript, two reference letters, and a personal statement by the deadline.");
const multiItems = catalogueApplicationChecklist(multiAward);
check(
  "an award mentioning multiple materials returns all of them",
  multiItems.some((item) => item.id === "transcript") &&
    multiItems.some((item) => item.id === "reference") &&
    multiItems.some((item) => item.id === "statement")
);
check("multiple materials are each returned exactly once", multiItems.length === 3);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
} else {
  console.log("\nAll checks passed.");
}
