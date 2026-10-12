import { catalogueQuestions, type CatalogueAward } from "../app/lib/catalogue-matching.ts";

function makeAward(details: string, overrides: Partial<CatalogueAward> = {}): CatalogueAward {
  return {
    id: "test-award",
    section: "Arts and Science Students",
    title: "Test Award",
    details,
    sourceUrl: "https://example.com",
    sourceLabel: "Test source",
    applicationRequired: true,
    ...overrides,
  };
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

// Regression case: the Gowan Foundation No. II Prize. "Canadian" describes the
// plants, not the applicant's citizenship; "Department of Biology" is a mailing
// address, not a program restriction. Neither should generate a question.
const gowan = makeAward(
  "Founded by the late Sir James R. Gowan, K.C.M.G. Awarded for the best collection of Canadian plants. The plants must be good specimens, well pressed, and mounted on regular herbarium sheets or placed in other herbarium containers. They may represent any group of higher or lower plants. The collection must be submitted to the Department of Biology before 15 December."
);
const gowanQuestions = catalogueQuestions(gowan);
check("Gowan: no residency question", !gowanQuestions.some((q) => q.signal === "residency"));
check("Gowan: no program question", !gowanQuestions.some((q) => q.signal === "program"));

// A genuine citizenship/residency clause must still generate the residency
// question, with the exact clause quoted as evidence.
const residencyAward = makeAward(
  "This scholarship recognizes academic achievement. Applicants must be a Canadian citizen or permanent resident of Canada. A minimum grade average of 80% is required."
);
const residencyQuestions = catalogueQuestions(residencyAward);
const residencyQuestion = residencyQuestions.find((q) => q.signal === "residency");
check("Residency award: residency question generated", Boolean(residencyQuestion));
check(
  "Residency award: evidence quotes the citizenship sentence",
  residencyQuestion?.helper === `Published wording: “Applicants must be a Canadian citizen or permanent resident of Canada.”`
);

// A genuine program/faculty restriction must still generate the program
// question, with the exact clause quoted as evidence.
const programAward = makeAward(
  "This award is open to students enrolled in the Faculty of Engineering and Applied Science. Applicants must maintain a first-class average."
);
const programQuestions = catalogueQuestions(programAward);
const programQuestion = programQuestions.find((q) => q.signal === "program");
check("Program award: program question generated", Boolean(programQuestion));
check(
  "Program award: evidence quotes the enrollment sentence",
  programQuestion?.helper === `Published wording: “This award is open to students enrolled in the Faculty of Engineering and Applied Science.”`
);

// A department mentioned only as a mailing address must not trigger a program
// question, even outside the Gowan-specific wording above.
const mailingAward = makeAward("Applications must be submitted to the Department of Biology by December 15.");
const mailingQuestions = catalogueQuestions(mailingAward);
check("Mailing address: no program question", !mailingQuestions.some((q) => q.signal === "program"));

// A genuine program restriction with bare "student in the Department" pattern
// must generate the program question with the exact clause quoted.
const deptStudentAward = makeAward(
  "Awarded to a graduating student in the Department of Civil Engineering who has contributed to the betterment of campus life."
);
const deptStudentQuestions = catalogueQuestions(deptStudentAward);
const deptStudentProgramQuestion = deptStudentQuestions.find((q) => q.signal === "program");
check("Dept student award: program question generated", Boolean(deptStudentProgramQuestion));
check(
  "Dept student award: evidence quotes the department sentence",
  deptStudentProgramQuestion?.helper === `Published wording: “Awarded to a graduating student in the Department of Civil Engineering who has contributed to the betterment of campus life.”`
);

// Regression case: the F. W. Minkler Award. "years" describes the founder's
// career ("in his years in the field of education"), not the student's year
// of study, and "scholarship" describes a personal quality ("integrity,
// scholarship and contribution"), not a stated GPA/average. The real year
// signal ("upper year student") is in a later sentence and must win instead.
const minkler = makeAward(
  "Established by Mrs. Rachel S. Minkler in memory of Dr. Frederick W. Minkler who, in his years in the field of education, introduced many innovative measures in the continually expanding system. Awarded annually to the upper year student whose integrity, scholarship and contribution to Queen's University is outstanding."
);
const minklerQuestions = catalogueQuestions(minkler);
const minklerYearQuestion = minklerQuestions.find((q) => q.signal === "year");
check("Minkler: no academic question (bare 'scholarship' isn't a GPA/standing)", !minklerQuestions.some((q) => q.signal === "academic"));
check("Minkler: year question generated", Boolean(minklerYearQuestion));
check(
  "Minkler: year evidence quotes the 'upper year student' sentence, not the founder bio",
  minklerYearQuestion?.helper === `Published wording: “Awarded annually to the upper year student whose integrity, scholarship and contribution to Queen's University is outstanding.”`
);

// Regression case: bare "graduat" matched inside "Undergraduate" (a staff
// title here, unrelated to the student's own year/stage), and bare "year"
// matched a sentence that explicitly says there is NO year restriction.
const noYearRestrictionAward = makeAward(
  "Contact the Undergraduate Coordinator in your department for more information. This award may be held by a student in any year of any program."
);
const noYearRestrictionQuestions = catalogueQuestions(noYearRestrictionAward);
check(
  "No year restriction: no year question (bare 'graduat' inside 'Undergraduate', and explicit 'any year')",
  !noYearRestrictionQuestions.some((q) => q.signal === "year")
);

// A genuine "graduating student" condition must still generate the year
// question — the word-boundary fix must not suppress real conjugations of
// "graduate".
const graduatingAward = makeAward("This scholarship is awarded to a graduating student in the Faculty of Arts and Science.");
const graduatingQuestions = catalogueQuestions(graduatingAward);
check("Graduating student: year question generated", graduatingQuestions.some((q) => q.signal === "year"));

// Regression case: the Queen's School of English 75th Anniversary Award.
// "each year" describes the recurring application deadline, not the
// student's year of study, and bare "academic" matched the program's own
// name ("Canadian Academic English Experience Program"), not a GPA/standing
// statement. Neither should generate a question.
const englishAnniversary = makeAward(
  "Awarded to students enrolled in the Canadian Academic English Experience Program on the basis of an English composition. Application is by specified English composition and application form submitted to the Queen's School of English in July of each year."
);
const englishAnniversaryQuestions = catalogueQuestions(englishAnniversary);
check("English Anniversary Award: no year question ('each year' is the deadline cycle, not the student's year)", !englishAnniversaryQuestions.some((q) => q.signal === "year"));
check("English Anniversary Award: no academic question ('Academic' is part of the program's name)", !englishAnniversaryQuestions.some((q) => q.signal === "academic"));

// A genuine "second year" condition (a different ordinal than the existing
// "upper year"/"graduating" cases above, and phrased without "entering" so
// this specifically exercises the new ordinal-anchored pattern) must still
// generate the year question.
const secondYearAward = makeAward("This award is available to a student in their second year of study in any program.");
const secondYearQuestions = catalogueQuestions(secondYearAward);
check("Second year award: year question generated", secondYearQuestions.some((q) => q.signal === "year"));

// A genuine academic-performance condition, phrased without "standing"/"gpa"/
// "average"/"grades"/"merit" so this specifically exercises the new
// phrase-anchored "academic" pattern rather than one of the other
// alternatives, must still generate the academic question.
const academicPerformanceAward = makeAward("Applicants must maintain excellent academic performance throughout their studies.");
const academicPerformanceQuestions = catalogueQuestions(academicPerformanceAward);
check("Academic performance award: academic question generated", academicPerformanceQuestions.some((q) => q.signal === "academic"));

// Regression case (live catalogue, Prince Takamado / McLean Family Award in
// Student Design): a hyphenated ordinal-year phrase like "upper-year" must
// still generate the year question — the ordinal-anchored pattern must
// accept a hyphen, not just a space, between the ordinal and "year".
const hyphenatedYearAward = makeAward("This award is open to upper-year students in any faculty.");
const hyphenatedYearQuestions = catalogueQuestions(hyphenatedYearAward);
check("Hyphenated ordinal-year ('upper-year'): year question generated", hyphenatedYearQuestions.some((q) => q.signal === "year"));

// Regression case (live catalogue, Arts Management Award): the reversed
// "year <number>" order (number after "year", not an ordinal word before it)
// must still generate the year question.
const reversedYearAward = makeAward("Applicants must be enrolled in year three or four of their program.");
const reversedYearQuestions = catalogueQuestions(reversedYearAward);
check("Reversed 'year three': year question generated", reversedYearQuestions.some((q) => q.signal === "year"));

// Regression case (live catalogue, Civil Engineering '85 Award): a numeral
// ordinal ("4th year") must still generate the year question, not just the
// spelled-out word forms ("fourth year").
const numeralYearAward = makeAward("Restricted to students in their 4th year of study.");
const numeralYearQuestions = catalogueQuestions(numeralYearAward);
check("Numeral ordinal ('4th year'): year question generated", numeralYearQuestions.some((q) => q.signal === "year"));

// Regression case (live catalogue, R. Kenneth and Catherine Matheson Carty
// Award): "academic ability" is a genuine standing-style condition and must
// still generate the academic question, phrased without "standing"/"gpa"/
// "average"/"grades"/"merit"/"performance"/"achievement"/"status"/"record"/
// "excellence" so this specifically exercises the new "ability" alternative.
const academicAbilityAward = makeAward("Applicants must demonstrate strong academic ability.");
const academicAbilityQuestions = catalogueQuestions(academicAbilityAward);
check("Academic ability award: academic question generated", academicAbilityQuestions.some((q) => q.signal === "academic"));

// New signal: real catalogue wording for Indigenous eligibility must generate
// an "identity" question, with the exact sentence quoted as evidence.
const indigenousAward = makeAward("This bursary is limited to Indigenous students entering first year in any faculty.");
const indigenousQuestions = catalogueQuestions(indigenousAward);
const indigenousIdentityQuestion = indigenousQuestions.find((q) => q.signal === "identity");
check("Indigenous eligibility wording: identity question generated", Boolean(indigenousIdentityQuestion));
check(
  "Indigenous eligibility wording: evidence quotes the Indigenous sentence",
  indigenousIdentityQuestion?.helper === `Published wording: “This bursary is limited to Indigenous students entering first year in any faculty.”`
);

// Real catalogue wording for Black/racialized eligibility must generate an
// "identity" question.
const blackRacializedAward = makeAward("This bursary supports Black Canadian students pursuing an undergraduate degree.");
const blackRacializedQuestions = catalogueQuestions(blackRacializedAward);
check("Black/racialized eligibility wording: identity question generated", blackRacializedQuestions.some((q) => q.signal === "identity"));

// Real catalogue wording for first-generation eligibility must generate an
// "identity" question.
const firstGenAward = makeAward(
  "Preference is given to students who are the first generation in their families to attend a post-secondary institution."
);
const firstGenQuestions = catalogueQuestions(firstGenAward);
// A "Preference is given" sentence is a selection preference, not an eligibility requirement,
// so it no longer generates a gating question (Task 1: preferences never gate a match).
check("First-generation PREFERENCE wording: no identity question", !firstGenQuestions.some((q) => q.signal === "identity"));
const firstGenRequiredAward = makeAward("Open to students who are the first generation in their families to attend a post-secondary institution.");
check("First-generation eligibility wording: identity question generated", catalogueQuestions(firstGenRequiredAward).some((q) => q.signal === "identity"));

// A sentence naming multiple identity categories at once must still generate
// exactly one "identity" question (the multi-category resolution happens in
// catalogueChecklist, not here — this only confirms question generation).
const multiIdentityAward = makeAward(
  "Open to students who self-identify as Indigenous, Black Canadians or Visible Minority/Racialized students."
);
const multiIdentityQuestions = catalogueQuestions(multiIdentityAward);
check(
  "Multi-category identity wording: exactly one identity question generated",
  multiIdentityQuestions.filter((q) => q.signal === "identity").length === 1
);

// "Dependent children" wording (the more common real-world spelling, vs. the
// "dependants" spelling already covered) must also generate an "identity"
// question — the SignalRule regex must accept both spellings.
const dependentChildrenAward = makeAward("Open to students with dependent children who demonstrate financial need.");
const dependentChildrenQuestions = catalogueQuestions(dependentChildrenAward);
check("Dependent-children eligibility wording: identity question generated", dependentChildrenQuestions.some((q) => q.signal === "identity"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
