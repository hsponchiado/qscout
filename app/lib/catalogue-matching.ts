import type { AnswerValue, Evaluation, EvaluationStatus, ScholarshipQuestion } from "./scholarships-data";
import { amountBucket, parseAmount } from "./award-facts";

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
  // True only when this context was built from a real saved profile (Supabase row or its
  // sessionStorage snapshot). Absent/false means "no profile": emptyContext's placeholder values
  // (e.g. studyStage "current-undergrad") are then never read as facts -- nothing resolves from the
  // profile and no award is hard-rejected on profile grounds. Callers must opt in explicitly.
  hasProfile?: boolean;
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

// Strict program/faculty names, used to decide eligibility (unlike programSignals, which also
// carries interest words for ranking). A requirement names a program when an applicant sentence
// contains one of these; the profile confirms it only when the award names the student's own.
const programNames: Record<string, string[]> = {
  "Art History and Art Conservation": ["art history", "art conservation"],
  "Bio Psychology": ["biopsychology", "neuroscience"],
  Biochemistry: ["biochemistry"],
  Biology: ["biology"],
  Biotech: ["biotechnology"],
  Chemistry: ["chemistry"],
  "Classics and Archaeology": ["classics", "archaeology"],
  Commerce: ["commerce", "smith school of business"],
  Computing: ["computing", "computer science"],
  "Concurrent Education": ["concurrent education", "bachelor of education", "teacher education", "faculty of education"],
  "Drama and Music": ["drama", "music", "theatre"],
  Economics: ["economics"],
  "Employment Relations": ["employment relations"],
  Engineering: ["engineering", "applied science", "smith engineering"],
  "English Literature and Creative Writing": ["english literature", "english language and literature", "creative writing"],
  "Environmental Studies": ["environmental studies", "environmental science"],
  "Film and Media": ["film", "media studies"],
  "Fine Art": ["fine art", "visual art"],
  "French Studies": ["french studies", "french"],
  "Gender Studies": ["gender studies"],
  "Geography and Planning": ["geography", "planning"],
  "Geological Sciences": ["geological sciences", "geology"],
  "Global Development Studies": ["global development", "development studies"],
  "Health Sciences": ["health sciences"],
  History: ["history"],
  "International Studies": ["international studies"],
  "Kinesiology and Health Studies": ["kinesiology", "physical and health education", "physical education"],
  "Languages, Literatures, and Cultures": ["languages", "linguistics"],
  "Liberal Studies": ["liberal studies"],
  "Life Sciences": ["life sciences"],
  "Mathematics and Statistics": ["mathematics", "statistics"],
  Philosophy: ["philosophy"],
  "Physics, Engineering Physics, and Astronomy": ["physics", "astronomy", "engineering physics"],
  "Political Studies": ["political studies", "political science", "politics"],
  Psychology: ["psychology"],
  Religion: ["religious studies", "religion"],
  Sociology: ["sociology"],
};
// Named programs no onboarding answer covers (a student in them picks "Other").
const otherProgramNames = ["nursing", "law", "medicine", "rehabilitation", "public health", "policy studies", "mba"];
const programNamePattern = [...Object.values(programNames).flat(), ...otherProgramNames].sort((a, b) => b.length - a.length).map((name) => name.replace(/ /g, "\\s+")).join("|");
const namedProgram = new RegExp(`\\b(?:${programNamePattern})\\b`, "gi");

// "a student entering fourth year in Smith Engineering", "a first year engineering student". A
// lookbehind anchors it to an applicant noun earlier in the clause, so the match (and its index,
// used for preference detection) starts at the program name itself.
const applicantNamesProgram = `(?<=\\b(?:students?|undergraduates?|candidates?|applicants?|recipients?)\\b[^.;]{0,160}?)\\b(?:${programNamePattern})\\b|\\b(?:${programNamePattern})(?=\\s+(?:students?|undergraduates?)\\b)`;

// The "who can apply" part of a requirement sentence: from its first applicant noun up to where it
// turns to selection or topic ("on the basis of", "judged to have submitted the best essay on any
// aspect of theatre ... history"), so a topic word never confirms a program.
function applicantClause(evidence: string): string {
  // Starts a few words before the noun, so "Computing students" / "a first year engineering student" count.
  // ("Drama and Music to students" -> from "students": a preposition ends the lead-in.)
  const nounAt = evidence.search(/\b(?:students?|undergraduates?|candidates?|applicants?|recipients?)\b/i);
  if (nounAt === -1) return evidence;
  const leadIn = evidence.slice(0, nounAt).match(/(?:\b[\w&'’-]+\s+){0,3}$/)?.[0] ?? "";
  const afterPreposition = leadIn.split(/\b(?:to|by|of|from|at|for|in|on|with)\s+/i).pop() ?? "";
  const rest = evidence.slice(nounAt - afterPreposition.length);
  const end = rest.search(/\b(?:on the basis of|based on|judged|essays?|papers?|thesis|for (?:the )?best|for proficiency|who (?:has|have) (?:shown|demonstrated|made|submitted))\b/i);
  return end === -1 ? rest : rest.slice(0, end);
}

const programOpenWording = /\bnatural history\b|\b(?:in |of )?(?:any|all) (?:faculty|faculties|school|schools|department|departments|discipline)(?: or (?:school|faculty))?\b|\b(?:any|all) (?:[\w-]+ ){0,4}?program(?:me)?s?\b(?! (?:in|at|of|offered by) [A-Z])|\bgrade 1[12]u?\b[^.;]*/gi;

function namedPrograms(text: string): string[] {
  return [...text.matchAll(namedProgram)].map((match) => match[0].toLowerCase().replace(/\s+/g, " "));
}

// true: an explicit "in/entering/beyond/after <ordinal> year" phrase agrees with the student's
// year; false: such phrases exist and none agree; null: no explicit phrase, so nothing is known.
function yearMatch(text: string, year: string, studyStage?: string): boolean | null {
  const yearNumber = Number(year.match(/[1-4]/)?.[0]);
  if (!yearNumber) return null;
  const matches = [...text.matchAll(/(entering|in|beyond|after)\s+(?:the\s+)?(first|second|third|fourth|final|graduating)\s+year/g)];
  if (matches.length === 0) return null;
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

function yearLooksRelevant(text: string, year: string, studyStage?: string) {
  return !year || yearMatch(text, year, studyStage) !== false;
}

// True only when the award's program *requirement* names programs and none is the student's own.
// Program words elsewhere (donor history, preferences, essay topics) never hide an award.
function programRequirementConflicts(award: CatalogueAward, context: ScholarshipContext): boolean {
  const mine = programNames[context.program];
  if (!mine) return false; // no program, or "Other": nothing to compare
  // A pointer row ("Commerce awards", "Nursing awards") stands for another faculty's award page.
  const pointer = /^[\w&'’ ]{1,40} awards\.?$/i.test(award.details.trim()) ? namedPrograms(award.details) : [];
  if (pointer.length) return !pointer.some((name) => mine.includes(name));
  const requirement = catalogueConditions(award).requirements.find((condition) => condition.signal === "program");
  if (!requirement) return false;
  const named = namedPrograms(applicantClause(requirement.evidence.replace(programOpenWording, (match) => " ".repeat(match.length))));
  return named.length > 0 && !named.some((name) => mine.includes(name));
}

export function initiallyLooksEligible(award: CatalogueAward, context: ScholarshipContext) {
  if (!context.hasProfile) return true; // no profile: nothing known, so nothing to reject on
  const text = catalogueText(award);
  if (programRequirementConflicts(award, context) || !yearLooksRelevant(text, context.year, context.studyStage)) return false;
  // The source page's audience tag loses to the award's own "students in any year" wording.
  if (award.audience === "entering-undergrad" && context.studyStage !== "entering-undergrad" && !/\bin any year\b/.test(text)) return false;
  if (context.studyStage !== "graduate" && /\bgraduate student|graduate program|graduate degree|master'?s|doctoral\b/.test(text) && !/undergraduate|any year of an undergraduate/.test(text)) return false;
  if (context.studyStage === "graduate" && /\bundergraduate student|undergraduate degree|entering first year of an undergraduate\b/.test(text) && !/graduate/.test(text)) return false;
  if (context.residency === "canadian" && /japanese nationality|citizens of ukraine|ukrainian students/.test(text)) return false;
  return true;
}

function profileTokens(values: string[]) {
  return values.flatMap((value) => value.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 3));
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
    const amount = parseAmount(award.details);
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
  summary: string; // short requirement name, e.g. "Financial need"
  label: string; // the question asked on /eligibility
  keyword: RegExp;
  exclude?: RegExp;
  ignore?: RegExp; // global; matches are blanked (same length, so indexes line up) before matching
};

const signalRules: SignalRule[] = [
  {
    signal: "program",
    summary: "Program, department, or faculty",
    label: "Does your program, department, or faculty match the field described?",
    keyword: new RegExp(`${/\b((?:students?|undergraduates?|graduates?|candidates?)\s+(?:currently\s+)?(?:enrolled|registered|studying|majoring)\s+in|(?:students?|undergraduates?|graduates?|candidates?)\s+in\s+(?:the\s+)?(?:department|faculty|school|program|programme)(?:\s+of)?|(?:students?|undergraduates?|graduates?|candidates?)\s+in\b.{0,50}(?:programs?|programmes?|departments?|facult(?:y|ies)|schools?)\b|open to students in|restricted to students in|available to students in|the facult(?:y|ies) of|the departments? of|the schools? of|(?:year|years|students?) (?:of|in) (?:the|an?) (?:[\w&'-]+\s+){1,5}?program(?:me)?\b|(?:program(?:me)?|years?) of study in)\b/i.source}|${applicantNamesProgram}`, "i"),
    // Also selection-process sentences ("Selection will be made by the Faculty of Arts and Science
    // Awards Committee") and "science, medicine or other Faculty" (open to every faculty).
    exclude: /\b(submit(?:ted)?|send|sent|mail(?:ed)?|deliver(?:ed)?|address(?:ed)?|apply|application)\b[^.!?]{0,20}\bto\b|^(?:selection|the successful candidates?|candidates will be|nominations?|recipients? will be selected|applications?)\b|\bor (?:any )?other (?:facult(?:y|ies)|programs?|schools?)\b/i,
    // "in any faculty or school" / "any degree program" open the award to everyone (but "any
    // program in Smith Engineering" names one, so that stays); high-school course wording ("Grade
    // 12U Mathematics") is a course condition (cannotAssessRules), not a program; blanked so it can't read as a
    // restriction, while the rest of the sentence ("a graduate of Smith Engineering") still counts.
    ignore: programOpenWording,
  },
  {
    signal: "year",
    summary: "Year or study stage",
    label: "Does your current year or study stage match the award description?",
    keyword: /entering|\b(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|final|upper|senior|graduating|current)[\s-]+year\b|\byear[\s-]+(?:one|two|three|four|five|1|2|3|4|5)\b|\bgraduat|beyond the second|second, third|third or fourth/i,
    // "Open to all undergraduate students, including those in the graduating year" widens, not restricts.
    exclude: /\bany year\b|\bopen to all\b|\bincluding those in\b/i,
  },
  {
    signal: "academic",
    summary: "Academic standing",
    label: "Do you meet the academic standing, GPA, or average described?",
    keyword: /academic\s+(?:standing|performance|achievement|status|record|excellence|ability)|gpa|average|\bstanding\b|grades|merit/i,
  },
  {
    signal: "impact",
    summary: "Leadership or involvement",
    label: "Do you have the leadership, volunteer, community, or involvement experience described?",
    keyword: /leadership|volunteer|community|extra-curricular|extracurricular|involvement|service|teamwork/i,
  },
  {
    signal: "need",
    summary: "Financial need",
    label: "Can you demonstrate the financial need described?",
    keyword: /financial need|bursary|financial statement/i,
  },
  {
    signal: "residency",
    summary: "Citizenship or residency",
    label: "Do you meet the citizenship or residency condition described?",
    keyword: /canadian citizen|citizen of canada|canadian national|permanent resident|resident of canada|international student|study permit|protected person|japanese national(?:ity)?|ukrainian citizen|citizens? of ukraine/i,
  },
  {
    signal: "experience",
    summary: "Research, exchange, or placement experience",
    label: "Do you have the research, exchange, practicum, travel, or placement experience described?",
    // Essays, portfolios, and compositions are application materials (applicationMaterialRules),
    // not eligibility conditions, so they never generate a gating question here.
    keyword: /\b(?:research|exchange|practicum|travel|field course|conference|q u b s|qubs|internship)/i,
  },
  {
    signal: "identity",
    summary: "Identity group named in the award",
    label: "Do you identify with the underserved or underrepresented group described in this award?",
    keyword: /indigenous|black canadian|black student|racialized|visible minority|first[\s-]generation|first in (?:their|his|her) famil(?:y|ies)|\bdisabilit(?:y|ies)\b|\bdependants?\b|dependent child(?:ren)?|single parent/i,
  },
  {
    signal: "enrolment",
    summary: "Full-time enrolment",
    label: "Are you enrolled as a full-time student?",
    keyword: /\bfull[\s-]time\b/i,
    // "full-time or part-time" isn't a restriction; high-school wording is about the past.
    exclude: /\bpart[\s-]time\b|\bhigh school\b|\bsecondary school\b/i,
  },
];

// Mandatory conditions QScout can detect but has no question or profile field for. They keep
// an award in "Needs review" (never a strong match) and are shown as "QScout can't check this".
const cannotAssessRules: { signal: string; summary: string; keyword: RegExp }[] = [
  { signal: "origin", summary: "Secondary school or home address on admission", keyword: /\b(?:graduates? of|from)\b[^.;]{0,80}\b(?:secondary schools?|high schools?|collegiate)\b|\baddress on admission\b/i },
  { signal: "plans", summary: "Stated career or study plans", keyword: /\bintention of pursuing\b|\bintends? to pursue\b|\bplanning to\b/i },
  // "graduates of the Pathways to Education Program": an outside program, not a Queen's one.
  { signal: "outside-program", summary: "Completed a named outside program", keyword: /\bgraduates? of the [A-Z][\w'’-]*(?: [A-Za-z][\w'’-]*){0,5} Program\b/ },
  { signal: "courses", summary: "Completed specific courses", keyword: /\b(?:completed|taken|passed)\b[^.;]{0,40}\bcourses?\b|\ba pass in [A-Z][a-z]+ \d{3}\b|\bgrade 1[12]u?\b/i },
  { signal: "selected", summary: "Selected for a specific program", keyword: /\bselected to attend\b|\baccepted (?:to|into) the\b/i },
  { signal: "region", summary: "Province or region of residence", keyword: /\b(?:Ontario|Quebec|Québec|British Columbia|Alberta|Saskatchewan|Manitoba|Nova Scotia|New Brunswick|Newfoundland|Prince Edward Island|Eastern Ontario|Northern Ontario)\s+(?:students?|residents?)\b|\bresidents? of (?:the )?(?:Ontario|Quebec|Québec|British Columbia|Alberta|Saskatchewan|Manitoba|Nova Scotia|New Brunswick|Newfoundland|Prince Edward Island|province)\b/ },
  { signal: "certificate", summary: "Enrolled in a specific certificate", keyword: /\b(?:enrolled in|entering) the Certificate in [A-Z]/ },
  { signal: "plan", summary: "A specific option, major, or concentration", keyword: /\b[A-Z][\w]+ Option\b|\bmajoring in\b|\b(?:specialization|concentration) in\b/ },
  { signal: "athletics", summary: "Athletics or varsity involvement", keyword: /\b(?:varsity|inter-?university athletics|athletic|athletes?)\b/i },
];

// "...students ..., who are participating members of the Queen's Dance Club" -> qualifier
// "participating", org "the Queen's Dance Club". Anchored to the applicant: either an applicant
// noun ("students", "applicants", "candidates", "recipients") directly before "member(s) of", or
// "who are/is" preceded by an applicant noun in the same clause, or "must be". So a donor bio
// ("friends of Jane Doe, who is a member of the Board") or a selection committee doesn't match.
// Case-sensitive on purpose: the organization must be a capitalized proper name.
// The applicant anchor is a lookbehind so the match (and its index, used for preference
// detection) starts at the membership phrase itself, not at an earlier "student".
const membershipPattern = /(?<=\b(?:(?:[Ss]tudents?|[Aa]pplicants?|[Cc]andidates?|[Rr]ecipients?)\b(?:[^.;]{0,120}?\bwho (?:are|is))?|must be)\s+)(?:an?\s+|the\s+)?(?:(participating|active|current|registered)\s+)?members?\s+of\s+(the\s+)?([A-Z][\w'’&.-]*(?:\s+(?:of|and|for|&|[A-Z][\w'’&.-]*))*)/;

// The part of a sentence that can state who may receive the award. Renewal terms apply only
// after it is won, so everything from "(is) renewable for/provided/..." onward is dropped -- but
// "A renewable award for Canadian citizens ..." keeps its conditions. A sentence that opens as a
// tribute ("This award celebrates ...") states no conditions. The result is always a prefix of
// the sentence, so match indexes still line up with it.
const donorPurpose = /\bto (?:provide|assist|support|recognize|reward|encourage|help|benefit|be awarded|be given)\b|\bawarded\b|\b(?:open|available|given|granted) to\b|\beligib|\bfor (?:an? |the )?(?:[\w-]+\s+){0,2}?(?:students?|undergraduates?|applicants?|candidates?)\b/i;
function eligibilityText(sentence: string): string {
  if (/^(?:this|the) (?:award|prize|scholarship|bursary|fund|fellowship) celebrates\b/i.test(sentence)) return "";
  // "The terms for this award are cross listed with Exchange and Bader College awards ..." names
  // other awards sharing an application route (routeContext), not a condition on the student.
  if (/\bcross[\s-]listed\b/i.test(sentence)) return "";
  // Donor history ("Established in 1988 by ... a member of the Department of English.") describes
  // the donor, not the applicant -- unless it also states who the award is for ("Established ...
  // to assist students in Nursing.").
  if (/^(?:established|created|endowed|founded|last revised)\b/i.test(sentence) && !donorPurpose.test(sentence)) return "";
  return sentence.replace(/\b(?:(?:is|are|be) )?renewable\b(?!\s+(?:award|scholarship|bursary|prize|grant|fellowship)s?\b)[\s\S]*$/i, "");
}

// Selection preferences: criteria used to choose among eligible applicants. An explicit
// preference marker makes the rest of its sentence a preference for every signal; a tie-breaker
// sentence ("... will be used as the deciding factor") is a preference throughout.
const preferenceMarker = /\bpreferences?\b|\bpreferential\b|\bpriority\b|\bconsideration (?:will|may|shall) be given\b/i;
const tieBreaker = /\bdeciding factor\b|\btie[\s-]?break/i;
// "awarded on the basis of academic excellence to students in X": the basis clause (up to the
// recipient phrase) names merit criteria. Only merit signals become preferences there --
// "on the basis of financial need" or of a group/program still restricts who is eligible.
const basisMarker = /\b(?:on the basis of|based on)\b/gi;
const basisEnd = /\bto (?:an? |the )?(?:[\w-]+\s+){0,3}?(?:students?|candidates?|applicants?|undergraduates?|recipients?)\b|\bwho\b|\bwhose\b/i;
const meritSignals = new Set(["academic", "impact", "experience"]);

function isPreferenceClause(sentence: string, index: number, signal: string): boolean {
  if (tieBreaker.test(sentence)) return true;
  const preference = sentence.search(preferenceMarker);
  if (preference !== -1 && index >= preference) return true;
  if (!meritSignals.has(signal)) return false;
  for (const match of sentence.matchAll(basisMarker)) {
    const start = (match.index ?? 0) + match[0].length;
    const endOffset = sentence.slice(start).search(basisEnd);
    const end = endOffset === -1 ? sentence.length : start + endOffset;
    if (index >= start && index < end) return true;
  }
  return false;
}

type DetectedCondition = { signal: string; summary: string; label?: string; evidence: string };

// First requirement sentence for a condition, else first preference sentence. Every keyword hit
// in a sentence is examined: one hit outside a preference clause makes it a requirement, so a
// merit word inside "on the basis of ..." can't hide a later mandatory mention ("a cumulative
// GPA in the top 5%").
function findCondition(sentences: string[], signal: string, pattern: RegExp, exclude?: RegExp, ignore?: RegExp) {
  const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
  let preference: string | undefined;
  for (const sentence of sentences) {
    const raw = eligibilityText(sentence);
    const text = ignore ? raw.replace(ignore, (match) => " ".repeat(match.length)) : raw;
    if (exclude?.test(text)) continue;
    const indexes = [...text.matchAll(global)].map((match) => match.index ?? 0);
    if (indexes.length === 0) continue;
    if (indexes.some((index) => !isPreferenceClause(text, index, signal))) return { kind: "requirement" as const, evidence: sentence };
    preference ??= sentence;
  }
  return preference ? { kind: "preference" as const, evidence: preference } : null;
}

// Splits an award's published sentences into mandatory requirements and selection preferences.
// Application materials are a third, separate kind (catalogueApplicationChecklist) and never
// appear here, so neither preferences nor materials can gate a match.
export function catalogueConditions(award: CatalogueAward): { requirements: DetectedCondition[]; preferences: DetectedCondition[] } {
  const sentences = catalogueRequirementSentences(award);
  const requirements: DetectedCondition[] = [];
  const preferences: DetectedCondition[] = [];
  const add = (found: ReturnType<typeof findCondition>, condition: Omit<DetectedCondition, "evidence">) => {
    if (found) (found.kind === "requirement" ? requirements : preferences).push({ ...condition, evidence: found.evidence });
  };

  for (const rule of signalRules) {
    add(findCondition(sentences, rule.signal, rule.keyword, rule.exclude, rule.ignore), { signal: rule.signal, summary: rule.summary, label: rule.label });
  }

  const membershipSentence = sentences.find((sentence) => membershipPattern.test(eligibilityText(sentence)));
  if (membershipSentence) {
    const [, qualifier, article = "", rawOrg] = membershipPattern.exec(eligibilityText(membershipSentence))!;
    const org = article + rawOrg.replace(/(?:[\s.]+|\s+(?:of|and|for|&))+$/, "");
    add(findCondition([membershipSentence], "membership", membershipPattern), {
      signal: "membership",
      summary: `Member of ${org}`,
      label: `Are you ${qualifier ? `${/^[aeiou]/i.test(qualifier) ? "an" : "a"} ${qualifier}` : "a"} member of ${org}?`,
    });
  }

  for (const rule of cannotAssessRules) {
    add(findCondition(sentences, rule.signal, rule.keyword), { signal: rule.signal, summary: rule.summary });
  }
  return { requirements, preferences };
}

const yesNo = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "unsure", label: "I’m not sure" },
];

export function catalogueQuestions(award: CatalogueAward): CatalogueQuestion[] {
  return catalogueConditions(award).requirements
    .filter((condition) => condition.label)
    .map((condition) => ({ id: `${award.id}-${condition.signal}`, signal: condition.signal, label: condition.label!, helper: `Published wording: “${condition.evidence}”`, options: yesNo }));
}

// Only ever "yes", and only from a real saved profile (resolveSignal returns "unknown" otherwise).
export function catalogueProfileDefaults(award: CatalogueAward, context: ScholarshipContext): Record<string, AnswerValue> {
  const text = catalogueText(award);
  const defaults: Record<string, AnswerValue> = {};
  for (const condition of catalogueConditions(award).requirements) {
    if (condition.label && resolveSignal(condition.signal, context, undefined, condition.evidence, text) === "met") {
      defaults[`${award.id}-${condition.signal}`] = "yes";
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

// Profile answers confirm a requirement only on positive evidence: the student's own program
// keywords in the published sentence, an explicit year phrase that agrees, a generic academic
// wording with a top standing. Anything else stays unanswered for the student to confirm.
function resolveProgram(context: ScholarshipContext, evidence: string): ChecklistItemStatus {
  if (!context.program) return "unknown";
  // Only the award naming the student's own program confirms it -- not an interest word that
  // happens to appear ("technology" in a Commerce award). Anything else stays for the student.
  const mine = programNames[context.program] ?? [];
  const named = namedPrograms(applicantClause(evidence.replace(programOpenWording, (match) => " ".repeat(match.length))));
  if (mine.length && named.length && !named.some((name) => mine.includes(name))) return "flagged"; // defensive: initiallyLooksEligible rejects these
  return named.some((name) => mine.includes(name)) ? "met" : "unknown";
}

function resolveYear(context: ScholarshipContext, text: string, evidence: string): ChecklistItemStatus {
  if (!context.year) return "unknown";
  if (!yearLooksRelevant(text, context.year, context.studyStage)) return "flagged"; // defensive, as above
  return yearMatch(evidence.toLowerCase(), context.year, context.studyStage) === true ? "met" : "unknown";
}

// A numeric threshold (an average, GPA, percentage, rank) can't be confirmed from a coarse
// standing answer, so only generic merit wording ("academic excellence") resolves, and only
// for the top standing option ("strong" = "Excellent / competitive").
const academicThreshold = /\d|%|\bgpa of\b|\btop\s+\w+\s*(?:%|percent)|\bminimum\b|\baverage of\b/i;

function resolveAcademic(context: ScholarshipContext, evidence: string): ChecklistItemStatus {
  // Years ("Established in 2001") and dollar values aren't academic thresholds.
  if (academicThreshold.test(evidence.replace(/\b(?:19|20)\d{2}\b|\$\s?[\d,.]+/g, ""))) return "unknown";
  return context.academicStanding === "strong" ? "met" : "flagged";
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
  if (!context.hasProfile) return "unknown"; // no saved profile: nothing resolves from it
  // answer === "no" never reaches the checklist: any "no" makes the award not-eligible.
  switch (signal) {
    case "program":
      return resolveProgram(context, evidence);
    case "year":
      return resolveYear(context, text, evidence);
    case "residency":
      return resolveResidency(context, evidence);
    case "identity":
      return resolveIdentity(context, evidence);
    case "academic":
      return resolveAcademic(context, evidence);
    case "need":
      return resolveNeed(context);
    default:
      return "unknown"; // "impact", "experience", "enrolment", "membership": no profile field covers these
  }
}

// Mandatory requirements only (preferences never appear). A cannot-assess condition has no
// question and shows as "unknown" here; catalogueEligibility gives the precise four statuses.
export function catalogueChecklist(
  award: CatalogueAward,
  context: ScholarshipContext,
  answers: Record<string, AnswerValue> = {}
): ChecklistItem[] {
  const text = catalogueText(award);
  return catalogueConditions(award).requirements.map((condition) => ({
    signal: condition.signal,
    label: condition.label ?? condition.summary,
    status: condition.label ? resolveSignal(condition.signal, context, answers[`${award.id}-${condition.signal}`], condition.evidence, text) : "unknown",
    evidence: condition.evidence,
  }));
}

export type RequirementStatus = "confirmed" | "unanswered" | "unmet" | "cannot-assess";

export type Requirement = {
  signal: string;
  label: string; // short name, e.g. "Member of the Queen's Dance Club"
  status: RequirementStatus;
  evidence: string; // the published sentence that states it
  questionId?: string; // absent for cannot-assess requirements
};

export type SelectionPreference = { signal: string; label: string; evidence: string };

export type EligibilityModel = {
  status: EvaluationStatus;
  requirements: Requirement[]; // mandatory only
  preferences: SelectionPreference[]; // shown for context, never gate a match
  confirmed: number;
  assessed: number; // confirmed + unmet: requirements with a definite answer
  total: number; // every mandatory requirement, including cannot-assess
  notAssessed: boolean; // assessed === 0 -> show "Not assessed yet", never 0%
};

// The single source of truth for a catalogue award's status. "match" only when every mandatory
// requirement is confirmed; any unmet requirement -> not-eligible; anything else (unanswered,
// "I'm not sure", cannot-assess, or no detected requirements at all) -> review. A requirement is
// confirmed by the student's own "yes", or by a real saved profile when no answer is stored --
// the student's explicit answer always wins over the profile.
export function catalogueEligibility(award: CatalogueAward, context: ScholarshipContext, answers: Record<string, AnswerValue> = {}): EligibilityModel {
  const text = catalogueText(award);
  const { requirements: detected, preferences } = catalogueConditions(award);
  const requirements: Requirement[] = detected.map((condition) => {
    const base = { signal: condition.signal, label: condition.summary, evidence: condition.evidence };
    if (!condition.label) return { ...base, status: "cannot-assess" };
    const questionId = `${award.id}-${condition.signal}`;
    const answer = answers[questionId];
    const status: RequirementStatus = answer === "no" ? "unmet" : resolveSignal(condition.signal, context, answer, condition.evidence, text) === "met" ? "confirmed" : "unanswered";
    return { ...base, status, questionId };
  });
  const confirmed = requirements.filter((requirement) => requirement.status === "confirmed").length;
  const unmet = requirements.filter((requirement) => requirement.status === "unmet").length;
  const status: EvaluationStatus = !initiallyLooksEligible(award, context) || unmet > 0
    ? "not-eligible"
    : requirements.length > 0 && confirmed === requirements.length ? "match" : "review";
  return {
    status,
    requirements,
    preferences: preferences.map((preference) => ({ signal: preference.signal, label: preference.summary, evidence: preference.evidence })),
    confirmed,
    assessed: confirmed + unmet,
    total: requirements.length,
    notAssessed: confirmed + unmet === 0,
  };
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

export function catalogueEvaluation(award: CatalogueAward, context: ScholarshipContext, studentAnswers: Record<string, AnswerValue>): Evaluation {
  if (!initiallyLooksEligible(award, context)) return { status: "not-eligible", reason: "Based on your program, year, study stage, or residency, this award does not look like a likely fit, so QScout is not asking the extra questions." };
  const model = catalogueEligibility(award, context, studentAnswers);
  if (model.status === "not-eligible") return { status: "not-eligible", reason: "One of the award’s key conditions does not appear to match your answers." };
  if (model.status === "match") return { status: "match", reason: "Your answers match every requirement QScout detected in this award’s published description." };
  const reason = model.requirements.some((requirement) => requirement.status === "unanswered")
    ? "This award looks possible. Answer the questions to narrow the result."
    : model.requirements.some((requirement) => requirement.status === "cannot-assess")
      ? "This award looks possible, but it has a requirement QScout can’t check. Confirm it on the official page."
      : "This award looks possible, but its published description needs a manual review of the full details.";
  return { status: "review", reason };
}

// Awards one or two answers away from a strong match. A cannot-assess requirement means no
// answer can ever make it a match, so those are never quick wins.
export function findQuickWins(catalogue: CatalogueAward[], context: ScholarshipContext, answersByAward: Record<string, Record<string, AnswerValue>> = {}): CatalogueAward[] {
  return catalogue.filter((award) => {
    const model = catalogueEligibility(award, context, answersByAward[award.id] ?? {});
    if (model.status !== "review") return false;
    if (model.requirements.some((requirement) => requirement.status === "cannot-assess")) return false;
    const unresolved = model.requirements.filter((requirement) => requirement.status === "unanswered").length;
    return unresolved >= 1 && unresolved <= 2;
  });
}
