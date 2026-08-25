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
];
