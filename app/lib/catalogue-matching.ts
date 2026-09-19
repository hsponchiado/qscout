import type { AnswerValue, Evaluation, ScholarshipQuestion } from "./scholarships-data";

export type CatalogueAward = {
  id: string;
  section: string;
  title: string;
  details: string;
  sourceUrl: string;
  sourceLabel: string;
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};

export type ScholarshipContext = {
  studyStage: string;
  residency: string;
  academicStanding: string;
  program: string;
  year: string;
  interests: string[];
  skills: string[];
  opportunityTypes: string[];
  financialNeed?: string;
  eligibilityGroups?: string[];
  fundingAmount?: string;
};

export type CatalogueQuestion = ScholarshipQuestion & { signal: string };

export const emptyContext: ScholarshipContext = { studyStage: "current-undergrad", residency: "unsure", academicStanding: "unsure", program: "", year: "", interests: [], skills: [], opportunityTypes: [], financialNeed: "unsure", eligibilityGroups: [], fundingAmount: "any" };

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
  "Black or racialized student": ["black", "racialized", "african", "caribbean", "visible minority"],
  "First-generation university student": ["first-generation", "first generation"],
  "Student with a disability": ["disability", "disabilities"],
  "Varsity athlete": ["varsity", "student-athlete", "student athlete", "inter-university sport", "athletic"],
  "Student with dependants": ["dependant", "dependent child", "dependent children", "single parent"],
};

export function catalogueText(award: CatalogueAward) {
  return `${award.section} ${award.title} ${award.details}`.toLowerCase();
}

export function catalogueRequirementSentences(award: CatalogueAward) {
  // Don't split after a lone capital initial (e.g. "R." in "Sir James R.
  // Gowan" or the trailing "G." in "K.C.M.G.") or common honorific/degree
  // abbreviations (Dr., Mr., Mrs., etc.) — those aren't sentence ends.
  return award.details.split(/(?<!\b[A-Z]\.)(?<!\b(?:Dr|Mr|Mrs|Ms|Prof|St|Jr|Sr|Rev|Hon)\.)(?<=[.!?])\s+/).filter(Boolean);
}

export function catalogueApplicationHint(award: CatalogueAward) {
  const extractedApplicationHint = award.details.match(/(?:application|apply|applications|submit|nomination)[^.]{0,180}/i)?.[0];
  return extractedApplicationHint ?? (award.applicationRequired
    ? "Application instructions are included in the award details shown below."
    : "This is an automatic award. Queen's considers you without a separate application.");
}

function programLooksRelevant(text: string, program: string) {
  if (!program) return true;
  const signals = programSignals[program];
  if (!signals) return true;
  const explicitProgram = Object.values(programSignals).flat().some((signal) => text.includes(signal));
  if (!explicitProgram) return true;
  return signals.some((signal) => text.includes(signal));
}

function yearLooksRelevant(text: string, year: string, studyStage?: string) {
  if (!year) return true;
  const yearNumber = Number(year.match(/[1-4]/)?.[0]);
  if (!yearNumber) return true;
  const matches = [...text.matchAll(/(entering|in|beyond|after)\s+(?:the\s+)?(first|second|third|fourth|final|graduating)\s+year/g)];
  if (matches.length === 0) return true;
  const ordinalNumber: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, final: 4, graduating: 4 };
  return matches.some(([, qualifier, ordinal]) => {
    const n = ordinalNumber[ordinal];
    if (qualifier === "entering") {
      if (n === 1) return studyStage === "entering-undergrad";
      return studyStage !== "entering-undergrad" && yearNumber === n - 1;
    }
    if (qualifier === "in") return yearNumber === n;
    return yearNumber > n; // "beyond" / "after": has progressed past year n
  });
}

export function initiallyLooksEligible(award: CatalogueAward, context: ScholarshipContext) {
  const text = catalogueText(award);
  if (!programLooksRelevant(text, context.program) || !yearLooksRelevant(text, context.year, context.studyStage)) return false;
  if (award.audience === "entering-undergrad" && context.studyStage !== "entering-undergrad") return false;
  if (context.studyStage !== "graduate" && /\bgraduate student|graduate program|graduate degree|master'?s|doctoral\b/.test(text) && !/undergraduate|any year of an undergraduate/.test(text)) return false;
  if (context.studyStage === "graduate" && /\bundergraduate student|undergraduate degree|entering first year of an undergraduate\b/.test(text) && !/graduate/.test(text)) return false;
  if (context.residency === "canadian" && /japanese nationality|citizens of ukraine|ukrainian students/.test(text)) return false;
  return true;
}

function profileTokens(values: string[]) {
  return values.flatMap((value) => value.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 3));
}

function extractAwardAmount(text: string): number | null {
  const match = text.match(/\$\s?([\d,]+)/);
  if (!match) return null;
  return Number(match[1].replace(/,/g, ""));
}

function amountBucket(amount: number): "under-1000" | "1000-5000" | "over-5000" {
  if (amount < 1000) return "under-1000";
  if (amount <= 5000) return "1000-5000";
  return "over-5000";
}

export function catalogueRelevance(award: CatalogueAward, context: ScholarshipContext) {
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
  if (context.fundingAmount && context.fundingAmount !== "any") {
    const amount = extractAwardAmount(text);
    if (amount !== null && amountBucket(amount) === context.fundingAmount) score += 2;
  }
  if (/research|leadership|community|volunteer|exchange|travel|practicum|design|essay|poetry|music|drama/.test(text) && profileTokens(context.interests).some((token) => text.includes(token))) score += 2;
  if (context.eligibilityGroups?.some((group) => eligibilityGroupSignals[group]?.some((signal) => text.includes(signal)))) score += 4;
  return score;
}

export function recommendedAward(award: CatalogueAward, context: ScholarshipContext) {
  return initiallyLooksEligible(award, context) && catalogueRelevance(award, context) >= 3;
}

type SignalRule = {
  signal: string;
  label: string;
  keyword: RegExp;
  exclude?: RegExp;
};

const signalRules: SignalRule[] = [
  {
    signal: "program",
    label: "Does your program, department, or faculty match the field described?",
    keyword: /\b((?:students?|undergraduates?|graduates?|candidates?)\s+(?:currently\s+)?(?:enrolled|registered|studying|majoring)\s+in|(?:students?|undergraduates?|graduates?|candidates?)\s+in\s+(?:the\s+)?(?:department|faculty|school|program|programme)(?:\s+of)?|(?:students?|undergraduates?|graduates?|candidates?)\s+in\b.{0,50}(?:program|programme|department|faculty|school)\b|open to students in|restricted to students in|available to students in|the faculty of|the department of|the school of|program(?:me)? of study in)\b/i,
    exclude: /\b(submit(?:ted)?|send|sent|mail(?:ed)?|deliver(?:ed)?|address(?:ed)?|apply|application)\b[^.!?]{0,20}\bto\b/i,
  },
  {
    signal: "year",
    label: "Does your current year or study stage match the award description?",
    keyword: /entering|\b(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|final|upper|senior|graduating|current)[\s-]+year\b|\byear[\s-]+(?:one|two|three|four|five|1|2|3|4|5)\b|\bgraduat|beyond the second|second, third|third or fourth/i,
    exclude: /\bany year\b/i,
  },
  {
    signal: "academic",
    label: "Do you meet the academic standing, GPA, or average described?",
    keyword: /academic\s+(?:standing|performance|achievement|status|record|excellence|ability)|gpa|average|\bstanding\b|grades|merit/i,
  },
  {
    signal: "impact",
    label: "Do you have the leadership, volunteer, community, or involvement experience described?",
    keyword: /leadership|volunteer|community|extra-curricular|extracurricular|involvement|service|teamwork/i,
  },
  {
    signal: "need",
    label: "Can you demonstrate the financial need described?",
    keyword: /financial need|bursary|financial statement/i,
  },
  {
    signal: "residency",
    label: "Do you meet the citizenship or residency condition described?",
    keyword: /canadian citizen|citizen of canada|canadian national|permanent resident|resident of canada|international student|study permit|protected person|japanese national(?:ity)?|ukrainian citizen|citizens? of ukraine/i,
  },
  {
    signal: "experience",
    label: "Do you have the research, exchange, practicum, travel, submission, or portfolio item described?",
    keyword: /research|exchange|practicum|travel|field course|conference|q u b s|qubs|internship|portfolio|essay|poem|composition/i,
  },
  {
    signal: "identity",
    label: "Do you identify with the underserved or underrepresented group described in this award?",
    keyword: /indigenous|black canadian|black student|racialized|visible minority|first[\s-]generation|\bdisabilit(?:y|ies)\b|\bdependants?\b|dependent child(?:ren)?|single parent/i,
  },
];

export function catalogueQuestions(award: CatalogueAward): CatalogueQuestion[] {
  const sentences = catalogueRequirementSentences(award);
  const yesNo = [
    { value: "yes", label: "Yes" },
    { value: "no", label: "No" },
    { value: "unsure", label: "I’m not sure" },
  ];
  const questions: CatalogueQuestion[] = [];
  for (const rule of signalRules) {
    const evidence = sentences.find((sentence) => rule.keyword.test(sentence) && !rule.exclude?.test(sentence));
    if (!evidence) continue;
    questions.push({ id: `${award.id}-${rule.signal}`, signal: rule.signal, label: rule.label, helper: `Published wording: “${evidence}”`, options: yesNo });
  }
  return questions;
}

export function catalogueProfileDefaults(award: CatalogueAward, context: ScholarshipContext): Record<string, AnswerValue> {
  const text = catalogueText(award);
  const sentences = catalogueRequirementSentences(award);
  const defaults: Record<string, AnswerValue> = {};
  for (const rule of signalRules) {
    const evidence = sentences.find((sentence) => rule.keyword.test(sentence) && !rule.exclude?.test(sentence));
    if (!evidence) continue;
    if (resolveSignal(rule.signal, context, undefined, evidence, text) === "met") {
      defaults[`${award.id}-${rule.signal}`] = "yes";
    }
  }
  return defaults;
}

export type ChecklistItemStatus = "met" | "flagged" | "unknown";

export type ChecklistItem = {
  signal: string;
  label: string;
  status: ChecklistItemStatus;
  evidence: string;
};

function residencyMatches(evidence: string, residency: ScholarshipContext["residency"]): boolean {
  if (residency === "canadian" || residency === "permanent-resident") {
    return /canadian citizen|citizen of canada|canadian national|permanent resident|resident of canada/i.test(evidence);
  }
  if (residency === "international") {
    return /international student|study permit/i.test(evidence);
  }
  if (residency === "protected") {
    return /protected person/i.test(evidence);
  }
  return false;
}

function resolveResidency(context: ScholarshipContext, evidence: string): ChecklistItemStatus {
  if (!context.residency || context.residency === "unsure") return "flagged";
  return residencyMatches(evidence, context.residency) ? "met" : "flagged";
}

function resolveProgram(context: ScholarshipContext, text: string): ChecklistItemStatus {
  if (!context.program) return "unknown";
  // initiallyLooksEligible already required this to be true for the award to reach the
  // checklist at all, so this branch is defensive, not expected to ever return "flagged".
  return programLooksRelevant(text, context.program) ? "met" : "flagged";
}

function resolveYear(context: ScholarshipContext, text: string): ChecklistItemStatus {
  if (!context.year) return "unknown";
  // Same defensive note as resolveProgram: initiallyLooksEligible already checked this.
  return yearLooksRelevant(text, context.year, context.studyStage) ? "met" : "flagged";
}

function resolveAcademic(context: ScholarshipContext): ChecklistItemStatus {
  if (context.academicStanding === "strong" || context.academicStanding === "good") return "met";
  return "flagged"; // "other" (Onboarding's "Satisfactory or not sure") or unset
}

function resolveNeed(context: ScholarshipContext): ChecklistItemStatus {
  if (context.financialNeed === "yes") return "met";
  return "flagged"; // "no" or "unsure" — informational only, never excludes the award
}

// Reuses eligibilityGroupSignals (the same category-keyword map catalogueRelevance already
// uses for scoring) instead of re-deriving category keywords from the identity SignalRule's
// own regex, so the two never drift out of sync. Varsity athlete is excluded: it's out of
// scope for this signal (the live catalogue has zero awards with athletic eligibility
// wording; the static Athletic Scholarships award already covers that case separately).
function identityMatches(evidence: string, eligibilityGroups: string[] | undefined): ChecklistItemStatus {
  if (!eligibilityGroups || eligibilityGroups.length === 0) return "unknown";
  const lowerEvidence = evidence.toLowerCase();
  const namedGroups = Object.entries(eligibilityGroupSignals)
    .filter(([group]) => group !== "Varsity athlete")
    .filter(([, keywords]) => keywords.some((keyword) => new RegExp(`\\b${keyword}\\b`, "i").test(lowerEvidence)))
    .map(([group]) => group);

  return namedGroups.some((group) => eligibilityGroups.includes(group)) ? "met" : "flagged";
}

function resolveIdentity(context: ScholarshipContext, evidence: string): ChecklistItemStatus {
  return identityMatches(evidence, context.eligibilityGroups);
}

function resolveSignal(
  signal: string,
  context: ScholarshipContext,
  answer: AnswerValue | undefined,
  evidence: string,
  text: string
): ChecklistItemStatus {
  if (answer === "yes") return "met";
  if (answer === "unsure") return "flagged";
  // answer === "no" never reaches here: catalogueEvaluation already flips the whole award
  // to "not-eligible" on any "no" answer, and the checklist is never computed for those awards.
  switch (signal) {
    case "program":
      return resolveProgram(context, text);
    case "year":
      return resolveYear(context, text);
    case "residency":
      return resolveResidency(context, evidence);
    case "identity":
      return resolveIdentity(context, evidence);
    case "academic":
      return resolveAcademic(context);
    case "need":
      return resolveNeed(context);
    default:
      return "unknown"; // "impact", "experience": no profile field covers these
  }
}

function checklistLabel(signal: string): string {
  return signalRules.find((rule) => rule.signal === signal)?.label ?? signal;
}

export function catalogueChecklist(
  award: CatalogueAward,
  context: ScholarshipContext,
  answers: Record<string, AnswerValue> = {}
): ChecklistItem[] {
  const text = catalogueText(award);
  const sentences = catalogueRequirementSentences(award);
  const items: ChecklistItem[] = [];
  for (const rule of signalRules) {
    const evidence = sentences.find((sentence) => rule.keyword.test(sentence) && !rule.exclude?.test(sentence));
    if (!evidence) continue;
    const answer = answers[`${award.id}-${rule.signal}`];
    const status = resolveSignal(rule.signal, context, answer, evidence, text);
    items.push({ signal: rule.signal, label: checklistLabel(rule.signal), status, evidence });
  }
  return items;
}

export type ApplicationMaterial = {
  id: string;
  label: string;
  evidence: string;
};

type ApplicationMaterialRule = {
  id: string;
  label: string;
  keyword: RegExp;
  exclude?: RegExp;
};

const applicationMaterialRules: ApplicationMaterialRule[] = [
  { id: "transcript", label: "Academic transcript", keyword: /\btranscripts?\b/i },
  { id: "reference", label: "Reference or recommendation letter", keyword: /\breference letters?\b|\bletters? of reference\b|\bletters? of recommendation\b|\brecommendation letters?\b/i },
  { id: "statement", label: "Personal statement or essay", keyword: /\bpersonal statements?\b|\bstatement of intent\b|\bletter of intent\b|\bessays?\b|\bwritten submission\b|\bcover letters?\b/i },
  { id: "application-letter", label: "Letter of application", keyword: /\bletters? of application\b|\bapplication is by letter\b|\bapply by letter\b/i },
  { id: "resume", label: "Resume or CV", keyword: /\bresumes?\b|\bcurriculum vitae\b|\bcv\b/i },
  { id: "proof-of-enrollment", label: "Proof of enrolment or registration", keyword: /\bproof of (?:enrolment|enrollment|registration)\b|\bconfirmation of enrolment\b/i },
  { id: "financial-aid-profile", label: "SOLUS Financial Aid & Awards Profile", keyword: /\bfinancial aid and awards profile\b|\bsolus\b/i },
  { id: "nomination", label: "Faculty or department nomination", keyword: /\bnominat(?:e|ed|es|ing|ion|ions)\b|\bnominees?\b/i },
  { id: "portfolio", label: "Portfolio or work samples", keyword: /\bportfolios?\b/i },
  { id: "separate-application", label: "Separate application form", keyword: /\bseparate application\b|\bapplication forms?\b/i },
  { id: "interview", label: "Interview", keyword: /\binterviews?\b/i, exclude: /\brecipients?\b/i },
];

export function catalogueApplicationChecklist(award: CatalogueAward): ApplicationMaterial[] {
  const sentences = catalogueRequirementSentences(award);
  const items: ApplicationMaterial[] = [];
  for (const rule of applicationMaterialRules) {
    const evidence = sentences.find((sentence) => rule.keyword.test(sentence) && !rule.exclude?.test(sentence));
    if (!evidence) continue;
    items.push({ id: rule.id, label: rule.label, evidence });
  }
  return items;
}

export function catalogueMatchScore(checklist: ChecklistItem[]): number | null {
  const known = checklist.filter((item) => item.status !== "unknown");
  if (known.length === 0) return null;
  const met = known.filter((item) => item.status === "met").length;
  return Math.round((met / known.length) * 100);
}

export function catalogueConfidence(checklist: ChecklistItem[]): "high" | "medium" | "low" | null {
  if (checklist.length === 0) return null;
  const resolvedShare = checklist.filter((item) => item.status !== "unknown").length / checklist.length;
  if (resolvedShare >= 0.75) return "high";
  if (resolvedShare >= 0.4) return "medium";
  return "low";
}

export function catalogueEvaluation(award: CatalogueAward, context: ScholarshipContext, studentAnswers: Record<string, AnswerValue>): Evaluation {
  if (!initiallyLooksEligible(award, context)) return { status: "not-eligible", reason: "Based on your program, year, study stage, or residency, this award does not look like a likely fit, so QScout is not asking the extra questions." };
  // A question the profile already answers counts as answered here, exactly as it does on
  // /eligibility -- otherwise an award whose every condition the profile satisfies would sit in
  // "Needs review" forever, waiting on questions the student is never shown. The student's own
  // answers always win over a derived default.
  const answers: Record<string, AnswerValue> = { ...catalogueProfileDefaults(award, context), ...studentAnswers };
  const questions = catalogueQuestions(award);
  const answered = questions.filter((question) => answers[question.id]);
  if (answered.some((question) => answers[question.id] === "no")) return { status: "not-eligible", reason: "One of the award’s key conditions does not appear to match your answers." };
  if (questions.length > 0 && answered.length === questions.length && questions.every((question) => answers[question.id] === "yes")) return { status: "match", reason: "Your answers match the key conditions QScout detected in this award’s published description." };
  return { status: "review", reason: questions.length > 0 ? "This award looks possible. Answer the questions to narrow the result." : "This award looks possible, but its published description needs a manual review of the full details." };
}

export function findQuickWins(catalogue: CatalogueAward[], context: ScholarshipContext, answersByAward: Record<string, Record<string, AnswerValue>> = {}): CatalogueAward[] {
  return catalogue.filter((award) => {
    const answers = answersByAward[award.id] ?? {};
    const evaluation = catalogueEvaluation(award, context, answers);
    if (evaluation.status !== "review") return false;
    if (catalogueQuestions(award).length === 0) return false;
    const checklist = catalogueChecklist(award, context, answers);
    const unresolved = checklist.filter((item) => item.status !== "met").length;
    return unresolved >= 1 && unresolved <= 2;
  });
}
