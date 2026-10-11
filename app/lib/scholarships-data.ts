import type { ScholarshipContext } from "./catalogue-matching";

export type AnswerValue = string;

export type ScholarshipQuestion = {
  id: string;
  label: string;
  helper?: string;
  options: { value: AnswerValue; label: string }[];
};

export type EvaluationStatus = "match" | "review" | "not-eligible";

export type Evaluation = {
  status: EvaluationStatus;
  reason: string;
};

export type ScholarshipDefinition = {
  id: string;
  title: string;
  label: string;
  summary: string;
  value: string;
  application: string;
  requirements: string[];
  questions: ScholarshipQuestion[];
  evaluate: (answers: Record<string, AnswerValue>) => Evaluation;
  sourceUrl?: string;
  sourceLabel?: string;
  /** Defaults to "application". */
  applicationType?: "automatic" | "nomination" | "application" | "unknown";
  /** Published application steps; leave unset unless taken from the official page. */
  steps?: string[];
  documents?: string[];
};

export function statusText(status: EvaluationStatus) {
  if (status === "match") return "Strong match";
  if (status === "not-eligible") return "Doesn’t look eligible";
  return "Needs review: answer eligibility check";
}

export function staticLooksEligible(scholarship: ScholarshipDefinition, answers: Record<string, AnswerValue>) {
  if (scholarship.id === "general-bursary") return answers.enrolled !== "no" && answers.need !== "no";
  if (scholarship.id === "admission-bursaries") return answers.firstPostsecondary !== "no" && answers.enteringFirstYear !== "no";
  if (scholarship.id === "commitment-bursary") return answers.enteringFirstYear !== "no" && answers.need !== "no" && answers.group !== "no";
  if (scholarship.id === "automatic-awards") return answers.stage !== "graduate" && answers.registered !== "no";
  if (scholarship.id === "ogs") return answers.graduate !== "no" && answers.year !== "not-graduate" && answers.academic !== "no";
  if (scholarship.id === "athletic-awards") return answers.student !== "no" && answers.varsity !== "no";
  if (scholarship.id === "ontario-indigenous-bursary") return answers.identify !== "no" && answers.need !== "no";
  if (scholarship.id === "ontario-first-generation-bursary") return answers.firstGen !== "no" && answers.firstEntry !== "no" && answers.need !== "no";
  if (scholarship.id === "bill-7-award") return answers.identify !== "no" && answers.firstProgram !== "no" && answers.need !== "no";
  if (scholarship.id === "telus-student-bursary") return answers.age !== "no" && answers.firstDegree !== "no" && answers.programLength !== "no" && answers.socialImpact !== "no" && answers.criticalNeed !== "no";
  if (scholarship.id === "cnf-nursing-bursary") return answers.nursing !== "no" && answers.need !== "no" && answers.citizenship !== "other";
  return true;
}

const yesNoUnsure = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "unsure", label: "I’m not sure" },
];

export const scholarships: ScholarshipDefinition[] = [
  {
    id: "general-bursary",
    title: "Queen’s General Bursary",
    label: "Need-based funding",
    summary: "A non-repayable grant for current students who demonstrate financial need during their study period.",
    value: "Amount varies",
    application: "A new application is required each academic year through the Queen’s financial-aid application process.",
    sourceUrl: "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/general-bursary",
    sourceLabel: "View official General Bursary page",
    steps: [
      "Log into the SOLUS Student Centre and open the Financial Aid tile.",
      "Choose Online Award Applications, then “Queens General Bursary Application” (or “Queen’s Summer General Bursary Application”).",
      "Submit by the deadline: October 31 (Fall; Fall/Winter; Fall/Winter/Summer), February 15 (Winter; Winter/Summer), or August 4 (Summer term, undergraduate and first-term Education only).",
      "Apply again every year: the bursary is not renewed automatically, and incomplete or late applications are not considered.",
    ],
    documents: ["Budget of costs and resources for the study period"],
    requirements: [
      "Currently enrolled in a Queen’s degree program; full-time students are eligible and part-time students are assessed individually.",
      "Demonstrate financial need through a study-period budget covering resources and educational and living costs.",
      "Canadian citizens, permanent residents, and U.S. students generally must apply for and process government student aid first.",
      "International students are considered only where documented extenuating circumstances have changed their available resources.",
      "Applications must be complete and submitted by the applicable fall, winter, or summer deadline.",
    ],
    questions: [
      { id: "enrolled", label: "Are you currently enrolled in a Queen’s degree program?", options: yesNoUnsure },
      { id: "fullTime", label: "What is your current course load?", options: [{ value: "full-time", label: "Full-time" }, { value: "part-time", label: "Part-time" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "need", label: "Would you describe your current situation as demonstrating financial need?", options: yesNoUnsure },
      { id: "aid", label: "Have you applied for and processed government student aid for this study period?", helper: "This is generally required for Canadian, permanent-resident, and U.S. students.", options: yesNoUnsure },
      { id: "residency", label: "Which residency group best describes you?", options: [{ value: "canadian", label: "Canadian citizen" }, { value: "permanent-resident", label: "Permanent resident" }, { value: "us", label: "U.S. student" }, { value: "international", label: "International student" }, { value: "unsure", label: "I’m not sure" }] },
    ],
    evaluate: (answers) => {
      if (answers.enrolled === "no" || answers.need === "no") return { status: "not-eligible", reason: answers.enrolled === "no" ? "This bursary is for students currently enrolled in a Queen’s degree program." : "The General Bursary is assessed on demonstrated financial need." };
      if (answers.residency === "international" && answers.need === "yes" && answers.enrolled === "yes") return { status: "review", reason: "You may be considered if you can document an extenuating change to your financial resources." };
      if (answers.enrolled === "yes" && answers.need === "yes" && answers.aid === "yes") return { status: "match", reason: "Your answers line up with the main current-student and financial-need requirements." };
      return { status: "review", reason: "Answer the remaining questions to confirm your study status, need, and student-aid route." };
    },
  },
  {
    id: "admission-bursaries",
    title: "Undergraduate Admission Bursaries",
    label: "Entering students",
    summary: "Need-based bursaries for students entering their first year of a first-entry undergraduate degree.",
    value: "Varies by award",
    application: "One Financial Aid and Awards Profile is used to consider eligible admission bursaries.",
    sourceUrl: "https://www.queensu.ca/registrar/financial-aid/application-required/future-students/admission-bursaries",
    sourceLabel: "View official Admission Bursaries page",
    steps: [
      "Complete a Financial Aid and Awards Profile in SOLUS. It is the single application for all Queen’s need-based undergraduate admission bursaries.",
      "Students applying for an Admission Bursary should also apply for government student financial aid.",
    ],
    documents: ["Financial Aid and Awards Profile (SOLUS)"],
    requirements: [
      "Entering post-secondary studies for the first time.",
      "Entering first year of a full-time undergraduate degree in September or an eligible first-year program.",
      "Be a Canadian citizen, permanent resident, or protected person for most admission bursaries.",
      "Demonstrate financial need based on student and family resources and the cost of the program.",
      "Submit the Financial Aid and Awards Profile by the published deadline.",
    ],
    questions: [
      { id: "firstPostsecondary", label: "Would this be your first post-secondary program?", options: yesNoUnsure },
      { id: "enteringFirstYear", label: "Are you entering first year of a full-time undergraduate degree?", options: yesNoUnsure },
      { id: "residency", label: "What is your residency status?", options: [{ value: "canadian", label: "Canadian citizen" }, { value: "permanent-resident", label: "Permanent resident" }, { value: "protected", label: "Protected person" }, { value: "international", label: "International student" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.firstPostsecondary === "no" || answers.enteringFirstYear === "no") return { status: "not-eligible", reason: "These admission bursaries are intended for students entering post-secondary studies for the first time." };
      if (answers.residency === "international") return { status: "review", reason: "Most admission bursaries require Canadian citizenship, permanent-resident, or protected-person status; review other funding routes in your profile." };
      if (answers.firstPostsecondary === "yes" && answers.enteringFirstYear === "yes" && answers.need === "yes" && ["canadian", "permanent-resident", "protected"].includes(answers.residency)) return { status: "match", reason: "You appear to fit the main entering-student, residency, and financial-need criteria." };
      return { status: "review", reason: "A few answers are still needed before QScout can make a stronger match." };
    },
  },
  {
    id: "commitment-bursary",
    title: "Commitment Bursary",
    label: "Equity-focused funding",
    summary: "A need-based admission route for entering first-year students who identify with an underserved or underrepresented group.",
    value: "Varies by award",
    application: "Complete the applicable Financial Aid and Awards or Commitment Scholars application by its deadline.",
    sourceUrl: "https://www.queensu.ca/registrar/financial-aid/application-required/future-students/admission-bursaries",
    sourceLabel: "View official Admission Bursaries page",
    steps: ["Complete a Financial Aid and Awards Profile in SOLUS. Through it, Queen’s considers students for the Commitment Bursary (among other admission bursaries)."],
    documents: ["Financial Aid and Awards Profile (SOLUS)"],
    requirements: [
      "Entering first year of a first-entry undergraduate degree program.",
      "Demonstrate financial need.",
      "Self-identify as a member of an underserved or underrepresented group covered by the award.",
      "Meet the citizenship or residency requirements for the specific award.",
      "Submit the required application and supporting information on time.",
    ],
    questions: [
      { id: "enteringFirstYear", label: "Are you entering first year of a first-entry undergraduate degree?", options: yesNoUnsure },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
      { id: "group", label: "Do you identify with an underserved or underrepresented group addressed by this award?", helper: "Only share what you are comfortable sharing. QScout uses this answer to narrow the match.", options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "prefer-not", label: "Prefer not to say" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "residency", label: "Do you meet the award’s citizenship or residency requirement?", options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "unsure", label: "I’m not sure" }] },
    ],
    evaluate: (answers) => {
      if (answers.enteringFirstYear === "no" || answers.need === "no" || answers.group === "no") return { status: "not-eligible", reason: "This route requires entering first year, demonstrated need, and eligibility under the award’s group criteria." };
      if (answers.enteringFirstYear === "yes" && answers.need === "yes" && answers.group === "yes" && answers.residency === "yes") return { status: "match", reason: "Your answers align with the core Commitment Bursary criteria." };
      return { status: "review", reason: "Confirm your entering-student status, financial need, group eligibility, and residency before applying." };
    },
  },
  {
    id: "automatic-awards",
    title: "Automatic Undergraduate Awards",
    label: "Merit-based funding",
    summary: "Some admission and in-course awards are awarded automatically from academic and admission information.",
    value: "Varies by award",
    applicationType: "automatic",
    application: "No separate application for automatic awards. QScout will show the conditions to watch for and where the award normally appears.",
    requirements: [
      "Be admitted to or currently studying in an eligible undergraduate program.",
      "Meet the academic standing or admission-average requirement for the specific award.",
      "Remain registered and meet any continued-enrollment or course-load conditions.",
      "Some named awards add faculty, community, leadership, or identity criteria.",
    ],
    questions: [
      { id: "stage", label: "Which student stage describes you?", options: [{ value: "entering", label: "Entering undergraduate student" }, { value: "current", label: "Current undergraduate student" }, { value: "graduate", label: "Graduate student" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "academic", label: "How would you describe your academic standing?", options: [{ value: "strong", label: "Strong / competitive" }, { value: "developing", label: "Developing" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "registered", label: "Will you remain registered in an eligible undergraduate program?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.stage === "graduate" || answers.registered === "no") return { status: "not-eligible", reason: "This route is for eligible undergraduate admission or in-course awards." };
      if ((answers.stage === "entering" || answers.stage === "current") && answers.academic === "strong" && answers.registered === "yes") return { status: "match", reason: "You look like a good candidate to be reviewed for automatic undergraduate awards." };
      return { status: "review", reason: "Automatic awards vary by program and year, so QScout needs a clearer academic and enrollment picture." };
    },
  },
  {
    id: "ogs",
    title: "Ontario Graduate Scholarship",
    label: "Graduate funding",
    summary: "A merit-based graduate scholarship for eligible master’s and doctoral students studying in Ontario.",
    value: "$15,000 for one academic year",
    application: "A separate graduate scholarship application is required, with the deadline set by the department or program.",
    requirements: [
      "Be registered in or applying to an eligible full-time graduate program at Queen’s for the award year.",
      "Entering first or second graduate year: achieve an A- (first-class) average in each of the last two completed full-time-equivalent years.",
      "Entering third year or beyond: have at least an A- average across completed graduate courses.",
      "Meet the citizenship or study-permit category for the competition in which you apply.",
      "Submit the complete application, including required statements and references, by your department’s deadline.",
    ],
    questions: [
      { id: "graduate", label: "Are you applying to or enrolled in a full-time graduate program?", options: yesNoUnsure },
      { id: "year", label: "Which graduate stage applies to you?", options: [{ value: "year-1-2", label: "Entering first or second year" }, { value: "year-3-plus", label: "Entering third year or later" }, { value: "not-graduate", label: "Not a graduate student" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "academic", label: "Do you meet the A- / first-class academic minimum for your stage?", options: yesNoUnsure },
      { id: "residency", label: "Which OGS competition category applies to you?", options: [{ value: "canadian-pr", label: "Canadian citizen or permanent resident" }, { value: "visa", label: "International student with a study permit" }, { value: "other", label: "Another status" }, { value: "unsure", label: "I’m not sure" }] },
    ],
    evaluate: (answers) => {
      if (answers.graduate === "no" || answers.year === "not-graduate" || answers.academic === "no") return { status: "not-eligible", reason: "OGS requires eligible full-time graduate study and the applicable A- / first-class academic minimum." };
      if (answers.graduate === "yes" && ["year-1-2", "year-3-plus"].includes(answers.year) && answers.academic === "yes" && ["canadian-pr", "visa"].includes(answers.residency)) return { status: "match", reason: "You appear to meet the main graduate-study, academic, and competition-category requirements." };
      return { status: "review", reason: "Confirm your graduate year, academic average, study status, and OGS competition category." };
    },
  },
  {
    id: "athletic-awards",
    title: "Athletic Scholarships and Bursaries",
    label: "Student athletes",
    summary: "Athletics-related awards for eligible students participating in Queen’s inter-university sport.",
    value: "Varies by award",
    applicationType: "unknown",
    application: "Many athletic awards have no separate student application; selection is handled with Athletics and Recreation and Financial Aid.",
    requirements: [
      "Be a current student eligible to participate in Queen’s inter-university athletics.",
      "Be selected or supported through the applicable varsity team and Athletics and Recreation process.",
      "Maintain the academic and enrollment conditions attached to the award.",
      "Some need-based athletic bursaries may require additional financial-aid information.",
    ],
    questions: [
      { id: "student", label: "Are you currently enrolled at Queen’s?", options: yesNoUnsure },
      { id: "varsity", label: "Are you on, or being recruited to, a Queen’s inter-university varsity team?", options: yesNoUnsure },
      { id: "academic", label: "Can you meet the academic and enrollment conditions for your team and award?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.student === "no" || answers.varsity === "no") return { status: "not-eligible", reason: "These awards are connected to current Queen’s inter-university varsity participation." };
      if (answers.student === "yes" && answers.varsity === "yes" && answers.academic === "yes") return { status: "match", reason: "Your answers fit the main student-athlete pathway for these awards." };
      return { status: "review", reason: "Confirm your current enrollment, varsity participation, and academic standing with the team process." };
    },
  },
  {
    id: "ontario-indigenous-bursary",
    title: "Ontario Indigenous Student Bursary",
    label: "Indigenous students",
    summary: "A need-based bursary administered through OSAP for self-identified Indigenous students attending a publicly-assisted Ontario college, university, or Indigenous Institute.",
    value: "$1,000 to $3,500 (set by the institution)",
    application: "Ask your institution’s financial aid office for their Ontario Indigenous Student Bursary application. You do not need to have applied for OSAP first — this is always a separate application, whether or not you also apply for OSAP.",
    sourceUrl: "https://osap.gov.on.ca/OSAPPortal/en/A-ZListofAid/POCONT1_090874",
    sourceLabel: "View official OSAP bursary page",
    requirements: [
      "Self-identify as First Nations, Métis, or Inuit.",
      "Demonstrate financial need.",
      "Attend a publicly-assisted Ontario college, university, or Indigenous Institute; Queen’s qualifies.",
      "Submit a separate application through your institution’s financial aid office — applying for OSAP first is not required.",
    ],
    questions: [
      { id: "identify", label: "Do you self-identify as First Nations, Métis, or Inuit?", helper: "Only share what you are comfortable sharing. QScout uses this answer to narrow the match.", options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "prefer-not", label: "Prefer not to say" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.identify === "no" || answers.need === "no") return { status: "not-eligible", reason: "This bursary requires self-identifying as First Nations, Métis, or Inuit, and demonstrating financial need." };
      if (answers.identify === "yes" && answers.need === "yes") return { status: "match", reason: "Your answers fit the main self-identification and financial-need requirements." };
      return { status: "review", reason: "Confirm your self-identification and financial need before applying through your institution." };
    },
  },
  {
    id: "ontario-first-generation-bursary",
    title: "Ontario First Generation Bursary",
    label: "First-generation students",
    summary: "A need-based bursary administered through OSAP for students whose parent(s) have never attended a postsecondary program.",
    value: "$1,000 to $3,500 (set by the institution)",
    application: "Ask your institution’s financial aid office for their Ontario First Generation Bursary application. You do not need to have applied for OSAP first — this is always a separate application, whether or not you also apply for OSAP.",
    sourceUrl: "https://osap.gov.on.ca/OSAPPortal/en/A-ZListofAid/POCONT1_066879",
    sourceLabel: "View official OSAP bursary page",
    requirements: [
      "Your parent(s) have never participated in postsecondary studies, full-time or part-time, anywhere.",
      "Enrolled in a first-entry undergraduate program; second-entry programs such as law or medicine, and graduate programs, are not eligible.",
      "Do not already hold a postsecondary degree, diploma, or certificate.",
      "Demonstrate financial need.",
      "Attend a publicly-assisted Ontario college or university; Queen’s qualifies.",
    ],
    questions: [
      { id: "firstGen", label: "Are you the first in your family to attend a postsecondary program?", options: yesNoUnsure },
      { id: "firstEntry", label: "Are you enrolled in a first-entry undergraduate program (not law, medicine, or graduate studies)?", options: yesNoUnsure },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.firstGen === "no" || answers.firstEntry === "no" || answers.need === "no") return { status: "not-eligible", reason: "This bursary requires being the first in your family to attend a postsecondary program, enrollment in a first-entry undergraduate program, and demonstrated financial need." };
      if (answers.firstGen === "yes" && answers.firstEntry === "yes" && answers.need === "yes") return { status: "match", reason: "Your answers fit the main first-generation, first-entry-program, and financial-need requirements." };
      return { status: "review", reason: "Confirm your first-generation status, program type, and financial need before applying through your institution." };
    },
  },
  {
    id: "bill-7-award",
    title: "Bill 7 Award",
    label: "2SLGBTQ+ students",
    summary: "A one-time award for 2SLGBTQ+ students with financial need attending their first postsecondary program at an Ontario institution.",
    value: "$4,000 one-time",
    application: "Apply directly online at bill7award.ca (the Bill 7 Award Trust — an independent scholarship, not administered by your institution). You’ll need an OSAP estimate (or other provincial support estimate), proof of registration or acceptance, and a personal statement of 250 words or fewer.",
    sourceUrl: "https://bill7award.ca/",
    sourceLabel: "View official Bill 7 Award page",
    requirements: [
      "Self-identify as 2SLGBTQ+.",
      "Demonstrate financial need.",
      "Attending your first postsecondary program at an Ontario institution.",
      "Have an OSAP estimate (or other provincial support estimate) ready as a required supporting document — you’ll generally need to have already applied for available public financial support.",
    ],
    questions: [
      { id: "identify", label: "Do you self-identify as 2SLGBTQ+?", helper: "Only share what you are comfortable sharing. QScout uses this answer to narrow the match.", options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "prefer-not", label: "Prefer not to say" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "firstProgram", label: "Is this your first postsecondary program?", options: yesNoUnsure },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.identify === "no" || answers.firstProgram === "no" || answers.need === "no") return { status: "not-eligible", reason: "This award requires self-identifying as 2SLGBTQ+, being in your first postsecondary program, and demonstrating financial need." };
      if (answers.identify === "yes" && answers.firstProgram === "yes" && answers.need === "yes") return { status: "match", reason: "Your answers fit the main self-identification, program, and financial-need requirements." };
      return { status: "review", reason: "Confirm your self-identification, program status, and financial need before applying through your institution." };
    },
  },
  {
    id: "telus-student-bursary",
    title: "TELUS Student Bursaries",
    label: "Critical financial need",
    summary: "A national bursary for students aged 17–29 with critical financial need who commit to leading a social impact initiative during their first undergraduate degree or diploma.",
    value: "$5,000 for university students or $3,000 for college students, applied directly to tuition",
    application: "Apply directly through the TELUS Friendly Future Foundation via Scholarship Partners Canada during the annual application window — historically a few weeks starting in early March, closing early once 700 applications are received. Check the official page for the current cycle’s dates.",
    sourceUrl: "https://www.friendlyfuture.com/en/foundation/social-impact-bursary",
    sourceLabel: "View official TELUS Friendly Future Foundation page",
    requirements: [
      "Be between 17 and 29 years old.",
      "Pursuing your first undergraduate degree or diploma, at least 2 years in length, with at least 1 year remaining at the time of application.",
      "Demonstrate critical financial need, beyond typical need-based aid.",
      "Commit to leading a social impact initiative with a positive social or environmental impact in your community during your studies.",
      "Apply within the annual application window; the competition closes early once 700 applications are received.",
    ],
    questions: [
      { id: "age", label: "Are you between 17 and 29 years old?", options: yesNoUnsure },
      { id: "firstDegree", label: "Would this be your first undergraduate degree or diploma?", options: yesNoUnsure },
      { id: "programLength", label: "Is your program at least 2 years long, with at least 1 year remaining?", options: yesNoUnsure },
      { id: "socialImpact", label: "Are you willing to commit to leading a social impact initiative in your community during your studies?", options: yesNoUnsure },
      { id: "criticalNeed", label: "Would you describe your financial situation as critical, beyond typical financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.age === "no" || answers.firstDegree === "no" || answers.programLength === "no" || answers.socialImpact === "no" || answers.criticalNeed === "no") return { status: "not-eligible", reason: "This bursary requires being 17–29, in your first undergraduate degree or diploma with the right program length remaining, willing to lead a social impact initiative, and facing critical financial need." };
      if (answers.age === "yes" && answers.firstDegree === "yes" && answers.programLength === "yes" && answers.socialImpact === "yes" && answers.criticalNeed === "yes") return { status: "match", reason: "Your answers fit all five core requirements for this bursary." };
      return { status: "review", reason: "Confirm your age, program status, program length remaining, willingness to lead a social impact initiative, and financial need before applying." };
    },
  },
  {
    id: "cnf-nursing-bursary",
    title: "Canadian Nurses Foundation Bursaries",
    label: "Nursing students",
    summary: "Need-based bursaries for nursing students across Canada; one application considers you for every award you qualify for.",
    value: "Varies by award (CNF distributes over $400,000 annually across all its scholarships and bursaries)",
    application: "One online application through the Canadian Nurses Foundation’s portal considers you for every scholarship and bursary you’re eligible for.",
    sourceUrl: "https://cnf-fiic.ca/scholarships/",
    sourceLabel: "View official Canadian Nurses Foundation page",
    requirements: [
      "Canadian citizen or permanent resident.",
      "Enrolled in a nursing program in Canada (a Bachelor of Nursing Science or equivalent RN-track program qualifies).",
      "Have completed at least 4 courses in your program, with at least 2 semesters remaining after you apply.",
      "Currently enrolled and actively studying in the program you’re applying for.",
      "Demonstrate financial need for bursary consideration, separate from CNF’s merit-based scholarships.",
    ],
    questions: [
      { id: "nursing", label: "Are you enrolled in a nursing program (e.g. a Bachelor of Nursing Science) in Canada?", options: yesNoUnsure },
      { id: "citizenship", label: "What is your citizenship or residency status?", options: [{ value: "canadian", label: "Canadian citizen" }, { value: "permanent-resident", label: "Permanent resident" }, { value: "other", label: "Another status" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "progress", label: "Have you completed at least 4 courses, with at least 2 semesters left in your program?", options: yesNoUnsure },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.nursing === "no" || answers.need === "no" || answers.citizenship === "other") return { status: "not-eligible", reason: "These bursaries require enrollment in a Canadian nursing program, Canadian citizenship or permanent residency, and demonstrated financial need." };
      if (answers.nursing === "yes" && answers.need === "yes" && answers.progress === "yes" && ["canadian", "permanent-resident"].includes(answers.citizenship)) return { status: "match", reason: "Your answers fit the main program, citizenship, progress, and financial-need requirements." };
      return { status: "review", reason: "Confirm your program enrollment, citizenship status, program progress, and financial need before applying." };
    },
  },
];

export function deriveStaticAnswers(profileContext: ScholarshipContext): Record<string, Record<string, AnswerValue>> {
  // No real saved profile: blank every profile field so nothing resolves (emptyContext's
  // placeholder studyStage etc. must never be read as facts). Every answer stays "unsure".
  const context: ScholarshipContext = profileContext.hasProfile ? profileContext : { ...profileContext, studyStage: "", residency: "unsure", academicStanding: "unsure", program: "", year: "", financialNeed: "unsure", eligibilityGroups: [] };
  const stage = context.studyStage;
  const knownStage = stage === "current-undergrad" || stage === "entering-undergrad" || stage === "graduate";
  const hasEligibilityGroup = (context.eligibilityGroups?.length ?? 0) > 0;
  const isVarsityAthlete = context.eligibilityGroups?.includes("Varsity athlete") ?? false;
  return {
    "general-bursary": {
      enrolled: stage === "current-undergrad" ? "yes" : "unsure",
      need: context.financialNeed ?? "unsure",
      aid: "unsure",
      residency: context.residency,
      fullTime: "unsure",
    },
    "admission-bursaries": {
      firstPostsecondary: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      enteringFirstYear: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      need: context.financialNeed ?? "unsure",
      residency: context.residency,
    },
    "commitment-bursary": {
      enteringFirstYear: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      need: context.financialNeed ?? "unsure",
      group: hasEligibilityGroup ? "yes" : "unsure",
      residency: "unsure",
    },
    "automatic-awards": {
      stage: stage === "graduate" ? "graduate" : stage === "entering-undergrad" ? "entering" : stage === "current-undergrad" ? "current" : "unsure",
      academic: context.academicStanding === "strong" ? "strong" : "unsure",
      registered: "unsure",
    },
    "ogs": {
      graduate: stage === "graduate" ? "yes" : knownStage ? "no" : "unsure",
      year: "unsure",
      academic: context.academicStanding === "strong" ? "yes" : "unsure",
      residency: context.residency === "international" ? "visa" : context.residency === "canadian" || context.residency === "permanent-resident" ? "canadian-pr" : "unsure",
    },
    "athletic-awards": {
      student: stage === "current-undergrad" ? "yes" : "unsure",
      varsity: isVarsityAthlete ? "yes" : "unsure",
      academic: "unsure",
    },
    "ontario-indigenous-bursary": {
      identify: context.eligibilityGroups?.includes("Indigenous student") ? "yes" : "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "ontario-first-generation-bursary": {
      firstGen: context.eligibilityGroups?.includes("First-generation university student") ? "yes" : "unsure",
      firstEntry: "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "bill-7-award": {
      identify: context.eligibilityGroups?.includes("2SLGBTQ+ student") ? "yes" : "unsure",
      firstProgram: "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "telus-student-bursary": {
      age: "unsure",
      firstDegree: "unsure",
      programLength: "unsure",
      socialImpact: "unsure",
      criticalNeed: context.financialNeed ?? "unsure",
    },
    "cnf-nursing-bursary": {
      nursing: context.program && context.program !== "Other" ? "no" : "unsure",
      citizenship: context.residency === "international" ? "other" : context.residency === "canadian" || context.residency === "permanent-resident" ? context.residency : "unsure",
      progress: "unsure",
      need: context.financialNeed ?? "unsure",
    },
  };
}

export function isResolvedFromProfile(currentValue: AnswerValue | undefined, profileDefault: AnswerValue | undefined): boolean {
  if (profileDefault === undefined || profileDefault === "unsure") return false;
  return currentValue === profileDefault;
}

/** The answers a real saved profile alone gives one static award: definite, valid options only (never "unsure"). */
export function staticProfileDefaults(scholarship: ScholarshipDefinition, context: ScholarshipContext): Record<string, AnswerValue> {
  if (!context.hasProfile) return {};
  const raw = deriveStaticAnswers(context)[scholarship.id] ?? {};
  const validOptionValues: Record<string, Set<string>> = Object.fromEntries(scholarship.questions.map((question) => [question.id, new Set(question.options.map((option) => option.value))]));
  return Object.fromEntries(Object.entries(raw).filter(([questionId, value]) => value && value !== "unsure" && validOptionValues[questionId]?.has(value)));
}
