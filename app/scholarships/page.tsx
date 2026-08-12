"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bookmark, Check, ChevronDown, CircleHelp, ExternalLink, Sparkles } from "lucide-react";
import SilkBackground from "../components/SilkBackground";
import Logo from "../components/Logo";
import { getSupabaseClient, loadProfile } from "../lib/profile";
import { loadSavedAwards, saveAward, unsaveAward } from "../lib/saved-scholarships";
import { deadlineSortKey, extractDeadline } from "../lib/deadline";

type AnswerValue = string;

type ScholarshipQuestion = {
  id: string;
  label: string;
  helper?: string;
  options: { value: AnswerValue; label: string }[];
};

type EvaluationStatus = "match" | "review" | "not-eligible";

type Evaluation = {
  status: EvaluationStatus;
  reason: string;
};

type ScholarshipDefinition = {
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

type CatalogueAward = {
  id: string;
  section: string;
  title: string;
  details: string;
  sourceUrl: string;
  sourceLabel: string;
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};

type ScholarshipContext = {
  studyStage: string;
  residency: string;
  academicStanding: string;
  program: string;
  year: string;
  interests: string[];
  skills: string[];
  opportunityTypes: string[];
  exclusions: string[];
  financialNeed?: string;
  eligibilityGroups?: string[];
  fundingAmount?: string;
  applicationEffort?: string;
};

type CatalogueQuestion = ScholarshipQuestion & { signal: string };
type ScholarshipListItem =
  | { kind: "static"; scholarship: ScholarshipDefinition }
  | { kind: "catalogue"; award: CatalogueAward };

type EligibilityPayload = {
  kind: "static" | "catalogue";
  id: string;
  label: string;
  title: string;
  summary: string;
  value: string;
  application: string;
  requirements: string[];
  questions: ScholarshipQuestion[];
};

const emptyContext: ScholarshipContext = { studyStage: "current-undergrad", residency: "unsure", academicStanding: "unsure", program: "", year: "", interests: [], skills: [], opportunityTypes: [], exclusions: [], financialNeed: "unsure", eligibilityGroups: [], fundingAmount: "any", applicationEffort: "any" };
const officialScholarshipsUrl = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";

function eligibilityHref(payload: EligibilityPayload) {
  const params = new URLSearchParams({
    kind: payload.kind,
    id: payload.id,
    label: payload.label,
    title: payload.title,
    summary: payload.summary,
    value: payload.value,
    application: payload.application,
    requirements: JSON.stringify(payload.requirements),
    questions: JSON.stringify(payload.questions),
  });
  return `/eligibility?${params.toString()}`;
}

const programSignals: Record<string, string[]> = {
  "Art History and Art Conservation": ["art history", "art conservation", "visual art"],
  "Bio Psychology": ["biopsychology", "bio-psychology", "neuroscience", "behavioural neuroscience"],
  Biochemistry: ["biochemistry", "molecular biology", "biochemical"],
  Biology: ["biology", "biological sciences", "ecology", "zoology", "botany"],
  Biotech: ["biotechnology", "biotech"],
  Chemistry: ["chemistry", "chemical sciences"],
  "Classics and Archaeology": ["classics", "archaeology", "ancient history", "classical studies"],
  Commerce: ["commerce", "business", "accounting", "finance", "marketing", "entrepreneur", "social impact", "management"],
  Computing: ["computing", "computer", "software", "technology", "data", "artificial intelligence", "machine learning", "cyber"],
  "Concurrent Education": ["concurrent education", "teacher education", "teaching"],
  "Drama and Music": ["drama", "theatre", "music", "performing arts"],
  Economics: ["economics", "econometrics"],
  "Employment Relations": ["employment relations", "labour relations", "industrial relations", "human resources"],
  Engineering: ["engineering", "civil", "chemical", "mechanical", "materials", "mining", "geological", "design innovation"],
  "English Literature and Creative Writing": ["english literature", "creative writing", "literary studies"],
  "Environmental Studies": ["environmental studies", "environmental science", "sustainability"],
  "Film and Media": ["film", "media studies", "cinema", "film and media"],
  "Fine Art": ["fine art", "studio art", "visual art"],
  "French Studies": ["french studies", "francophone"],
  "Gender Studies": ["gender studies", "women's studies", "sexuality studies"],
  "Geography and Planning": ["geography", "urban planning", "regional planning", "cartography"],
  "Geological Sciences": ["geological sciences", "geology", "earth science", "earth sciences"],
  "Global Development Studies": ["global development", "international development", "development studies"],
  "Health Sciences": ["health", "nursing", "kinesiology", "medicine", "clinical", "biolog", "physical and health"],
  History: ["history", "historical studies"],
  "International Studies": ["international studies", "global affairs", "international relations"],
  "Kinesiology and Health Studies": ["kinesiology", "exercise science", "physical education"],
  "Languages, Literatures, and Cultures": ["languages, literatures", "linguistics", "modern languages"],
  "Liberal Studies": ["liberal studies", "interdisciplinary studies"],
  "Life Sciences": ["life sciences"],
  "Mathematics and Statistics": ["mathematics", "statistics", "applied mathematics", "actuarial"],
  Philosophy: ["philosophy"],
  "Physics, Engineering Physics, and Astronomy": ["physics", "astronomy", "engineering physics", "astrophysics"],
  "Political Studies": ["political studies", "political science", "public policy"],
  Psychology: ["psychology", "psychological science", "cognitive science"],
  Religion: ["religious studies", "theology"],
  Sociology: ["sociology", "social sciences"],
};

const eligibilityGroupSignals: Record<string, string[]> = {
  "Indigenous student": ["indigenous", "first nations", "métis", "metis", "inuit"],
  "Black or racialized student": ["black", "racialized", "african", "caribbean"],
  "First-generation university student": ["first-generation", "first generation"],
  "Student with a disability": ["disability", "disabilities"],
  "Varsity athlete": ["varsity", "student-athlete", "student athlete", "inter-university sport", "athletic"],
  "Student with dependants": ["dependant", "dependent child", "dependent children", "single parent"],
};

function catalogueText(award: CatalogueAward) {
  return `${award.section} ${award.title} ${award.details}`.toLowerCase();
}

function programLooksRelevant(text: string, program: string) {
  if (!program) return true;
  const signals = programSignals[program];
  if (!signals) return true;
  const explicitProgram = Object.values(programSignals).flat().some((signal) => text.includes(signal));
  if (!explicitProgram) return true;
  return signals.some((signal) => text.includes(signal));
}

function yearLooksRelevant(text: string, year: string) {
  if (!year) return true;
  const normalizedYear = year.toLowerCase();
  const yearNumber = normalizedYear.match(/[1-4]/)?.[0];
  if (!yearNumber) return true;
  const explicitYears = [...text.matchAll(/(?:entering|in|beyond|after)\s+(?:the\s+)?(?:first|second|third|fourth|final|graduating)\s+year/g)].map((match) => match[0]);
  if (explicitYears.length === 0) return true;
  const names: Record<string, string[]> = { "1": ["first"], "2": ["second"], "3": ["third"], "4": ["fourth", "final", "graduating"] };
  return explicitYears.some((value) => names[yearNumber].some((name) => value.includes(name)));
}

function initiallyLooksEligible(award: CatalogueAward, context: ScholarshipContext) {
  const text = catalogueText(award);
  if (!programLooksRelevant(text, context.program) || !yearLooksRelevant(text, context.year)) return false;
  if (award.audience === "entering-undergrad" && context.studyStage !== "entering-undergrad") return false;
  if (context.studyStage !== "graduate" && /\bgraduate student|graduate program|graduate degree|master'?s|doctoral\b/.test(text) && !/undergraduate|any year of an undergraduate/.test(text)) return false;
  if (context.studyStage === "graduate" && /\bundergraduate student|undergraduate degree|entering first year of an undergraduate\b/.test(text) && !/graduate/.test(text)) return false;
  if (context.residency === "canadian" && /japanese nationality|citizens of ukraine|ukrainian students/.test(text)) return false;
  return true;
}

function profileTokens(values: string[]) {
  return values.flatMap((value) => value.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 3));
}

function catalogueRelevance(award: CatalogueAward, context: ScholarshipContext) {
  const text = catalogueText(award);
  let score = 0;
  const program = context.program ? programSignals[context.program] : undefined;
  if (program?.some((signal) => text.includes(signal))) score += 8;
  else if (!Object.values(programSignals).flat().some((signal) => text.includes(signal))) score += 3;

  const tokens = profileTokens([...context.interests, ...context.skills]);
  const matchedTokens = new Set(tokens.filter((token) => text.includes(token)));
  score += Math.min(6, matchedTokens.size);
  if (context.opportunityTypes.some((type) => /scholar|fund|bursar/i.test(type))) score += 2;
  if (context.financialNeed === "yes" && /bursary|financial need|need-based/.test(text)) score += 3;
  if (context.academicStanding === "strong" && /merit|academic|gpa|average|standing/.test(text)) score += 2;
  if (context.applicationEffort === "automatic" && /automatic|no separate application/.test(text)) score += 3;
  if (context.applicationEffort === "essay" && /essay|reference|statement|proposal/.test(text)) score += 2;
  if (context.fundingAmount === "over-5000" && /\$?(?:[5-9],?\d{3}|\d{2,3},\d{3})|major award|full tuition/.test(text)) score += 2;
  if (/research|leadership|community|volunteer|exchange|travel|practicum|design|essay|poetry|music|drama/.test(text) && profileTokens(context.interests).some((token) => text.includes(token))) score += 2;
  if (context.exclusions.some((exclusion) => text.includes(exclusion.toLowerCase()))) score -= 6;
  if (context.eligibilityGroups?.some((group) => eligibilityGroupSignals[group]?.some((signal) => text.includes(signal)))) score += 4;
  return score;
}

function recommendedAward(award: CatalogueAward, context: ScholarshipContext) {
  return initiallyLooksEligible(award, context) && catalogueRelevance(award, context) >= 3;
}

function catalogueQuestions(award: CatalogueAward): CatalogueQuestion[] {
  const text = catalogueText(award);
  const questions: CatalogueQuestion[] = [];
  const yesNo = yesNoUnsure;
  const add = (signal: string, label: string, helper: string) => questions.push({ id: `${award.id}-${signal}`, signal, label, helper, options: yesNo });
  if (/program|faculty|department|school of|engineering|nursing|commerce|biology|drama|history|physics|kinesiology/.test(text)) add("program", "Does your program, department, or faculty match the field described?", "This question is based on the field-specific wording in the award description.");
  if (/entering|year|upper year|final year|graduat|beyond the second|second, third|third or fourth/.test(text)) add("year", "Does your current year or study stage match the award description?", "QScout detected a year or study-stage condition in the award details.");
  if (/academic|gpa|average|standing|grades|merit|scholarship/.test(text)) add("academic", "Do you meet the academic standing, GPA, or average described?", "Use your current academic record; QScout will not make a final award decision.");
  if (/leadership|volunteer|community|extra-curricular|extracurricular|involvement|service|teamwork/.test(text)) add("impact", "Do you have the leadership, volunteer, community, or involvement experience described?", "The award description mentions experience beyond coursework.");
  if (/financial need|bursary|financial statement/.test(text)) add("need", "Can you demonstrate the financial need described?", "Some awards require a separate financial statement or need assessment.");
  if (/canadian|permanent resident|citizen|residency|japanese nationality|ukrainian/.test(text)) add("residency", "Do you meet the citizenship or residency condition described?", "Only answer yes when the award’s wording clearly applies to you.");
  if (/research|exchange|practicum|travel|field course|conference|q u b s|qubs|internship|portfolio|essay|poem|composition/.test(text)) add("experience", "Do you have the research, exchange, practicum, travel, submission, or portfolio item described?", "The complete requirement is shown above this question.");
  return questions;
}

function catalogueEvaluation(award: CatalogueAward, context: ScholarshipContext, answers: Record<string, AnswerValue>): Evaluation {
  if (!initiallyLooksEligible(award, context)) return { status: "not-eligible", reason: "Based on your program, year, study stage, or residency, this award does not look like a likely fit, so QScout is not asking the extra questions." };
  const questions = catalogueQuestions(award);
  const answered = questions.filter((question) => answers[question.id]);
  if (answered.some((question) => answers[question.id] === "no")) return { status: "not-eligible", reason: "One of the award’s key conditions does not appear to match your answers." };
  if (questions.length > 0 && answered.length === questions.length && questions.every((question) => answers[question.id] === "yes")) return { status: "match", reason: "Your answers match the key conditions QScout detected in this award’s published description." };
  return { status: "review", reason: questions.length > 0 ? "This award looks possible. Answer the questions to narrow the result." : "This award looks possible, but its published description needs a manual review of the full details." };
}

const yesNoUnsure = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "unsure", label: "I’m not sure" },
];

const scholarships: ScholarshipDefinition[] = [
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

const defaultAnswers = Object.fromEntries(scholarships.map((scholarship) => [scholarship.id, {}])) as Record<string, Record<string, AnswerValue>>;

function savedKey(kind: "static" | "catalogue", id: string) {
  return `${kind}:${id}`;
}

function statusText(status: EvaluationStatus) {
  if (status === "match") return "Strong match";
  if (status === "not-eligible") return "Doesn’t look eligible";
  return "Needs review";
}

function staticLooksEligible(scholarship: ScholarshipDefinition, answers: Record<string, AnswerValue>) {
  if (scholarship.id === "general-bursary") return answers.enrolled !== "no" && answers.need !== "no";
  if (scholarship.id === "admission-bursaries") return answers.firstPostsecondary !== "no" && answers.enteringFirstYear !== "no";
  if (scholarship.id === "commitment-bursary") return answers.enteringFirstYear !== "no" && answers.need !== "no" && answers.group !== "no";
  if (scholarship.id === "automatic-awards") return answers.stage !== "graduate" && answers.registered !== "no";
  if (scholarship.id === "ogs") return answers.graduate !== "no" && answers.year !== "not-graduate" && answers.academic !== "no";
  if (scholarship.id === "athletic-awards") return answers.student !== "no" && answers.varsity !== "no";
  return true;
}

function ScholarshipCard({ scholarship, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error" }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];

  return <article className={`scholarship-match-card ${evaluation.status}`}>
    <div className="scholarship-match-card-top">
      <div><span className="scholarship-page-label">{scholarship.label}</span><h3>{scholarship.title}</h3><p>{scholarship.summary}</p></div>
      <div className="scholarship-match-card-actions">
        <button type="button" className={`scholarship-save-toggle${saved ? " saved" : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button>
        <span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span>
      </div>
    </div>
    {actionHint === "signin" && <p className="scholarship-save-signin-hint">Sign in to save scholarships. <Link href="/">Sign in</Link></p>}
    {actionHint === "error" && <p className="scholarship-save-error-hint">Couldn't save that right now — try again.</p>}
    <div className="scholarship-match-meta"><span><b>Value:</b> {scholarship.value}</span><span><b>Application:</b> {scholarship.application}</span></div>
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award's description: {deadlineText}</p>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={officialScholarshipsUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
    {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className="scholarship-eligibility-link" href={eligibilityHref({ kind: "static", id: scholarship.id, label: scholarship.label, title: scholarship.title, summary: scholarship.summary, value: scholarship.value, application: scholarship.application, requirements: scholarship.requirements, questions: eligibilityQuestions })}>Open eligibility check</Link>}
    <details className="scholarship-details">
      <summary>Requirements shown in QScout <ChevronDown size={15} /></summary>
      <ul>{scholarship.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>
    </details>
  </article>;
}

function CatalogueCard({ award, context, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error" }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const extractedApplicationHint = award.details.match(/(?:application|apply|applications|submit|nomination)[^.]{0,180}/i)?.[0];
  const applicationHint = extractedApplicationHint ?? (award.applicationRequired
    ? "Application instructions are included in the award details shown below."
    : "This is an automatic award — Queen's considers you without a separate application.");
  const requirementSentences = award.details.split(/(?<=[.!?])\s+/).filter(Boolean);

  return <article className={`scholarship-match-card catalogue-award ${evaluation.status}`}>
    <div className="scholarship-match-card-top"><div><span className="scholarship-page-label">{award.section}</span><h3>{award.title}</h3><p>{requirementSentences.slice(0, 2).join(" ")}</p></div><div className="scholarship-match-card-actions"><button type="button" className={`scholarship-save-toggle${saved ? " saved" : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button><span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span></div></div>
    {actionHint === "signin" && <p className="scholarship-save-signin-hint">Sign in to save scholarships. <Link href="/">Sign in</Link></p>}
    {actionHint === "error" && <p className="scholarship-save-error-hint">Couldn't save that right now — try again.</p>}
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award's description: {deadlineText}</p>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={award.sourceUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
    {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className="scholarship-eligibility-link" href={eligibilityHref({ kind: "catalogue", id: award.id, label: award.section, title: award.title, summary: requirementSentences.slice(0, 2).join(" "), value: "See award details", application: applicationHint, requirements: requirementSentences, questions: eligibilityQuestions })}>Open eligibility check</Link>}
    <details className="scholarship-details"><summary>Show all requirements in QScout <ChevronDown size={15} /></summary><p className="catalogue-full-details">{award.details}</p></details>
  </article>;
}

export default function ScholarshipMatchesPage() {
  const [answers, setAnswers] = useState(defaultAnswers);
  const [view, setView] = useState<"recommended" | "all" | "matches" | "review" | "saved">("recommended");
  const [catalogue, setCatalogue] = useState<CatalogueAward[]>([]);
  const [catalogueAnswers, setCatalogueAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  const [context, setContext] = useState<ScholarshipContext>(emptyContext);
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [catalogueFetchedAt, setCatalogueFetchedAt] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [actionHint, setActionHint] = useState<{ key: string; type: "signin" | "error" } | null>(null);

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem("qscout-scholarship-answers") ?? window.localStorage.getItem("qscout-scholarship-answers");
      if (stored) {
        const generic = JSON.parse(stored) as Record<string, string>;
        setContext((current) => ({ ...current, studyStage: generic.studyStage ?? current.studyStage, residency: generic.residency ?? current.residency, academicStanding: generic.academicStanding ?? current.academicStanding }));
        setAnswers((current) => ({
          ...current,
          "general-bursary": { enrolled: generic.studyStage === "current-undergrad" ? "yes" : "unsure", need: generic.financialNeed, aid: "unsure", residency: generic.residency, fullTime: "unsure" },
          "admission-bursaries": { firstPostsecondary: generic.studyStage === "entering-undergrad" ? "yes" : "unsure", enteringFirstYear: generic.studyStage === "entering-undergrad" ? "yes" : "unsure", need: generic.financialNeed, residency: generic.residency },
          "commitment-bursary": { enteringFirstYear: generic.studyStage === "entering-undergrad" ? "yes" : "unsure", need: generic.financialNeed, group: generic.specialGroup === "none" ? "unsure" : "yes", residency: "unsure" },
          "automatic-awards": { stage: generic.studyStage === "graduate" ? "graduate" : generic.studyStage === "entering-undergrad" ? "entering" : "current", academic: generic.academicStanding === "strong" ? "strong" : "unsure", registered: "unsure" },
          "ogs": { graduate: generic.studyStage === "graduate" ? "yes" : "no", year: "unsure", academic: generic.academicStanding, residency: generic.residency === "international" ? "visa" : generic.residency === "canadian" ? "canadian-pr" : "unsure" },
          "athletic-awards": { student: generic.studyStage === "current-undergrad" ? "yes" : "unsure", varsity: generic.athlete, academic: "unsure" },
        }));
      }
      const storedSpecific = window.localStorage.getItem("qscout-scholarship-specific-answers");
      if (storedSpecific) setAnswers((current) => ({ ...current, ...(JSON.parse(storedSpecific) as Record<string, Record<string, AnswerValue>>)}));
      const storedCatalogue = window.localStorage.getItem("qscout-scholarship-catalogue-answers");
      if (storedCatalogue) setCatalogueAnswers(JSON.parse(storedCatalogue) as Record<string, Record<string, AnswerValue>>);
    } catch { /* use empty scholarship-specific answers */ }
  }, []);

  useEffect(() => {
    const storedProfile = window.sessionStorage.getItem("qscout-scholarship-profile");
    if (storedProfile) {
      try {
        const profile = JSON.parse(storedProfile) as Partial<ScholarshipContext>;
        setContext((current) => ({ ...current, ...profile, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes, exclusions: profile.exclusions ?? current.exclusions }));
      } catch { /* use the general answers */ }
    }
    fetch("/api/scholarships").then((response) => { if (!response.ok) throw new Error("Catalogue unavailable"); return response.json() as Promise<{ scholarships: CatalogueAward[]; fetchedAt: string }>; }).then((data) => { setCatalogue(data.scholarships); setCatalogueFetchedAt(data.fetchedAt); setCatalogueStatus("ready"); }).catch(() => setCatalogueStatus("offline"));
  }, []);

  useEffect(() => {
    const requestedView = new URLSearchParams(window.location.search).get("view");
    if (requestedView === "all" || requestedView === "matches" || requestedView === "review" || requestedView === "recommended") setView(requestedView);
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id ?? null));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) { setSavedKeys(new Set()); return; }
    loadSavedAwards(userId).then((rows) => setSavedKeys(new Set(rows.map((row) => savedKey(row.kind, row.id)))));
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    loadProfile(userId).then((profile) => {
      if (!profile) return;
      setContext((current) => ({ ...current, ...profile, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes, exclusions: profile.exclusions ?? current.exclusions }));
      try { window.sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify(profile)); } catch { /* keep in-memory context only */ }
    });
  }, [userId]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === "qscout-scholarship-specific-answers") {
        try { setAnswers((current) => ({ ...current, ...(JSON.parse(event.newValue ?? "{}") as Record<string, Record<string, AnswerValue>>)})); } catch { /* keep the current answers */ }
      }
      if (event.key === "qscout-scholarship-catalogue-answers") {
        try { setCatalogueAnswers(JSON.parse(event.newValue ?? "{}") as Record<string, Record<string, AnswerValue>>); } catch { /* keep the current answers */ }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const evaluations = useMemo(() => Object.fromEntries(scholarships.map((scholarship) => [scholarship.id, scholarship.evaluate(answers[scholarship.id] ?? {})])) as Record<string, Evaluation>, [answers]);
  const matches = scholarships.filter((scholarship) => evaluations[scholarship.id].status === "match");
  const reviewCount = scholarships.filter((scholarship) => evaluations[scholarship.id].status === "review").length;
  const normalizedSearch = search.trim().toLowerCase();
  const visibleScholarships = scholarships.filter((scholarship) => {
    const matchesSearch = normalizedSearch.length === 0 || `${scholarship.title} ${scholarship.label} ${scholarship.summary} ${scholarship.requirements.join(" ")}`.toLowerCase().includes(normalizedSearch);
    const status = evaluations[scholarship.id].status;
    const matchesView = view === "saved" ? savedKeys.has(savedKey("static", scholarship.id)) : normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? status !== "not-eligible" : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView;
  });
  const visibleCatalogue = catalogue.filter((award) => {
    const matchesSearch = normalizedSearch.length === 0 || `${award.title} ${award.section} ${award.details}`.toLowerCase().includes(normalizedSearch);
    const status = catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status;
    const matchesView = view === "saved" ? savedKeys.has(savedKey("catalogue", award.id)) : normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? recommendedAward(award, context) : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView;
  });
  const catalogueMatches = catalogue.filter((award) => catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status === "match").length;
  const catalogueReviews = catalogue.filter((award) => catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status === "review").length;
  const recommendedCount = catalogue.filter((award) => recommendedAward(award, context)).length + scholarships.filter((scholarship) => evaluations[scholarship.id].status !== "not-eligible").length;
  const totalMatches = matches.length + catalogueMatches;
  const totalReviews = reviewCount + catalogueReviews;
  const totalRoutes = scholarships.length + catalogue.length;
  const itemDeadlineText = (item: ScholarshipListItem) => extractDeadline(item.kind === "static" ? `${item.scholarship.application} ${item.scholarship.requirements.join(" ")}` : item.award.details);
  const orderedCards: ScholarshipListItem[] = [
    ...visibleScholarships.map((scholarship) => ({ kind: "static" as const, scholarship })),
    ...visibleCatalogue.map((award) => ({ kind: "catalogue" as const, award })),
  ].sort((left, right) => {
    if (view === "saved") return deadlineSortKey(itemDeadlineText(left)) - deadlineSortKey(itemDeadlineText(right));
    const leftStatus = left.kind === "static" ? evaluations[left.scholarship.id].status : catalogueEvaluation(left.award, context, catalogueAnswers[left.award.id] ?? {}).status;
    const rightStatus = right.kind === "static" ? evaluations[right.scholarship.id].status : catalogueEvaluation(right.award, context, catalogueAnswers[right.award.id] ?? {}).status;
    const priority = (status: EvaluationStatus) => status === "match" ? 0 : status === "review" ? 1 : 2;
    return priority(leftStatus) - priority(rightStatus);
  });
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(orderedCards.length / pageSize));
  const activePage = Math.min(page, pageCount);
  const paginatedCards = orderedCards.slice((activePage - 1) * pageSize, activePage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [view, search, catalogue.length]);

  const answer = (scholarshipId: string, questionId: string, value: string) => setAnswers((current) => {
    const next = { ...current, [scholarshipId]: { ...current[scholarshipId], [questionId]: value } };
    try {
      const serialized = JSON.stringify(next);
      window.sessionStorage.setItem("qscout-scholarship-specific-answers", serialized);
      window.localStorage.setItem("qscout-scholarship-specific-answers", serialized);
    } catch {
      // Keep the answer in memory if browser storage is unavailable.
    }
    return next;
  });
  const answerCatalogue = (awardId: string, questionId: string, value: string) => setCatalogueAnswers((current) => {
    const next = { ...current, [awardId]: { ...current[awardId], [questionId]: value } };
    try {
      const serialized = JSON.stringify(next);
      window.sessionStorage.setItem("qscout-scholarship-catalogue-answers", serialized);
      window.localStorage.setItem("qscout-scholarship-catalogue-answers", serialized);
    } catch {
      // Keep the answer in memory if browser storage is unavailable.
    }
    return next;
  });
  const toggleSave = (kind: "static" | "catalogue", id: string) => {
    const key = savedKey(kind, id);
    if (!userId) { setActionHint({ key, type: "signin" }); return; }
    setActionHint(null);
    const wasSaved = savedKeys.has(key);
    setSavedKeys((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(key); else next.add(key);
      return next;
    });
    const action = wasSaved ? unsaveAward(userId, kind, id) : saveAward(userId, kind, id);
    action.catch(() => {
      setSavedKeys((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(key); else next.delete(key);
        return next;
      });
      setActionHint({ key, type: "error" });
    });
  };

  return <main className="scholarship-page">
    <SilkBackground speed={5} scale={1} color="#11335D" noiseIntensity={1.5} rotation={0} />
    <div className="scholarship-page-top"><Link className="scholarship-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><Logo /></div>
    <section className="scholarship-page-hero"><p className="eyebrow">BUILT FOR QUEEN&apos;S STUDENTS • SCHOLARSHIP MATCHES</p><h1>Find funding that fits<span>✦</span></h1><p>QScout asks different questions for every scholarship, then explains which requirements you meet, which need review, and what to prepare next.</p></section>
    <section className="scholarship-page-card" aria-labelledby="matches-title">
      <div className="scholarship-page-card-heading"><div><p className="type">PERSONALIZED ELIGIBILITY CHECK</p><h2 id="matches-title">Your scholarship workspace</h2><p className="scholarship-workspace-intro">{totalMatches} strong {totalMatches === 1 ? "match" : "matches"} so far. Complete each card’s questions to make the result more precise.</p></div><div className="scholarship-page-badge"><Sparkles size={16} />Requirements on QScout</div></div>
      <div className="scholarship-summary"><div><strong>{totalMatches}</strong><span>strong matches</span></div><div><strong>{totalReviews}</strong><span>to review</span></div><div><strong>{totalRoutes}</strong><span>funding routes</span></div></div>
      <div className="scholarship-tabs"><button className={view === "recommended" ? "active" : ""} type="button" onClick={() => setView("recommended")}>Recommended for you <span>{recommendedCount}</span></button><button className={view === "all" ? "active" : ""} type="button" onClick={() => setView("all")}>All routes <span>{totalRoutes}</span></button><button className={view === "matches" ? "active" : ""} type="button" onClick={() => setView("matches")}>Strong matches <span>{totalMatches}</span></button><button className={view === "review" ? "active" : ""} type="button" onClick={() => setView("review")}>Needs review <span>{totalReviews}</span></button><button className={view === "saved" ? "active" : ""} type="button" onClick={() => setView("saved")}>Saved <span>{savedKeys.size}</span></button></div>
      <div className="scholarship-catalogue-toolbar"><div><b>Queen’s scholarship catalogue</b><small>{catalogueStatus === "loading" ? "Loading every listed award…" : catalogueStatus === "ready" ? `${catalogue.length} awards loaded from the published catalogue${catalogueFetchedAt ? ` · updated ${new Date(catalogueFetchedAt).toLocaleDateString()}` : ""}` : "The live catalogue is unavailable; showing the core routes."}</small></div><input aria-label="Search scholarships" placeholder="Search awards" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item) => {
        const deadlineText = view === "saved" ? itemDeadlineText(item) : undefined;
        return item.kind === "static"
          ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} onAnswer={(questionId, value) => answer(item.scholarship.id, questionId, value)} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} />
          : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} onAnswer={(questionId, value) => answerCatalogue(item.award.id, questionId, value)} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} />;
      })}</div>
      {orderedCards.length > 0 && pageCount > 1 && <nav className="scholarship-pagination" aria-label="Scholarship pages"><button type="button" disabled={activePage === 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage === pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button></nav>}
      {orderedCards.length === 0 && <div className="scholarship-page-empty"><CircleHelp size={20} /><h3>{view === "saved" ? "No saved scholarships yet" : "No routes in this view"}</h3><p>{view === "saved" ? "Tap the bookmark icon on any scholarship to save it here." : "Complete more scholarship-specific questions or adjust your search."}</p></div>}
      {view === "saved" && [...savedKeys].filter((key) => {
        const [kind, id] = key.split(":");
        if (kind === "static") return !scholarships.some((scholarship) => scholarship.id === id);
        return catalogueStatus === "ready" && catalogue.length > 0 && !catalogue.some((award) => award.id === id);
      }).map((key) => {
        const [kind, id] = key.split(":") as ["static" | "catalogue", string];
        return <div key={key} className="scholarship-save-unresolved"><p>QScout couldn't find this saved award ({id}) in today's catalogue. It may have been renamed or is temporarily unavailable.</p><button type="button" onClick={() => toggleSave(kind, id)}>Remove from saved</button></div>;
      })}
      <Link className="scholarship-page-edit" href="/scholarship">Edit general answers</Link>
    </section>
    <p className="scholarship-page-disclaimer">QScout’s eligibility summaries are designed to help you decide where to spend your time. Requirements, deadlines, and award amounts can change, so QScout will label information that needs a final confirmation before submission.</p>
  </main>;
}
