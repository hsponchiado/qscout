import type { StudentProfile } from "./profile";
import type { CatalogueAward } from "./catalogue-matching";
import { scholarships as staticScholarships } from "./scholarships-data";

export type SafeProfile = Partial<Pick<StudentProfile,
  "name" | "program" | "year" | "studyStage" | "academicStanding" |
  "fundingAmount" | "opportunityTypes" |
  "interests" | "skills"
>>;

export type CatalogueAwardWithQScoutUrl = CatalogueAward & { qscoutUrl: string };

const STATIC_AWARDS_URL = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";

// The 11 hand-curated static awards in chat-catalogue shape. Not embedded:
// they are always included in the chat context.
export const staticCatalogueAwards: CatalogueAward[] = staticScholarships.map((scholarship) => ({
  id: scholarship.id,
  section: scholarship.label,
  title: scholarship.title,
  details: `${scholarship.summary} ${scholarship.application} ${scholarship.requirements.join(" ")}`,
  sourceUrl: scholarship.sourceUrl ?? STATIC_AWARDS_URL,
  sourceLabel: scholarship.sourceLabel ?? "Queen's financial aid — featured funding routes",
  applicationRequired: true,
}));

export function buildSafeProfileSubset(profile: StudentProfile): SafeProfile {
  const { name, program, year, studyStage, academicStanding, fundingAmount, opportunityTypes, interests, skills } = profile;
  return { name, program, year, studyStage, academicStanding, fundingAmount, opportunityTypes, interests, skills };
}

function formatProfileLine(label: string, value: string | string[] | undefined): string | null {
  if (!value || (Array.isArray(value) && value.length === 0)) return null;
  return `${label}: ${Array.isArray(value) ? value.join(", ") : value}`;
}

// Queen's is in Kingston, Ontario — a single timezone for every student, so
// there's no per-user timezone to detect or store. Bucketed here (not left
// for the model to infer from a raw timestamp) so the greeting can't drift
// from actual clock arithmetic the model might get wrong.
export function currentTimeOfDayForGreeting(now: Date = new Date()): { timeLabel: string; greetingHint: string } {
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
  const timeLabel = `${formatter.format(now)} Eastern Time`;
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", hour: "numeric", hour12: false }).format(now));
  const greetingHint =
    hour >= 5 && hour < 12 ? "morning — use a \"good morning\" style greeting" :
    hour >= 12 && hour < 17 ? "afternoon — use a \"good afternoon\" style greeting" :
    hour >= 17 && hour < 21 ? "evening — use a \"good evening\" style greeting" :
    "late night — skip a time-of-day greeting like \"good night\" (that reads as a farewell, not a hello); just greet them plainly";
  return { timeLabel, greetingHint };
}

const RETRIEVED_HEADER = "Scholarships most relevant to this question (a subset of QScout's catalogue, not the full list):";
const RETRIEVED_NOTE = `

The scholarships below are only the best matches for this question, not the whole catalogue. If none of them fits, do not claim that no such award exists. Say you couldn't find a matching one here and suggest browsing the full list on the QScout scholarships page.`;

export function buildSystemPrompt(
  catalogue: CatalogueAwardWithQScoutUrl[],
  profile: SafeProfile,
  options: { retrieved?: boolean } = {}
): string {
  const catalogueBlock = catalogue
    .map((award) => `- ${award.title} (${award.section})\n  QScout page: ${award.qscoutUrl}\n  Official source: ${award.sourceUrl}\n  Details: ${award.details}`)
    .join("\n\n");

  // Explicit whitelist, not Object.entries(profile) — this is the second line of
  // defense against sensitive fields leaking, in case a caller ever passes a
  // full StudentProfile here instead of calling buildSafeProfileSubset first.
  // `name` is included deliberately (student-requested personalized greetings);
  // financialNeed/residency/eligibilityGroups remain excluded.
  const profileLines = [
    formatProfileLine("Name", profile.name),
    formatProfileLine("Program", profile.program),
    formatProfileLine("Year", profile.year),
    formatProfileLine("Study stage", profile.studyStage),
    formatProfileLine("Academic standing", profile.academicStanding),
    formatProfileLine("Preferred award size", profile.fundingAmount),
    formatProfileLine("Funding routes of interest", profile.opportunityTypes),
    formatProfileLine("Interests", profile.interests),
    formatProfileLine("Skills", profile.skills),
  ].filter((line): line is string => line !== null);

  const profileSection = profileLines.length > 0 ? `\n\nThe student's profile:\n${profileLines.join("\n")}` : "";
  const { timeLabel, greetingHint } = currentTimeOfDayForGreeting();

  return `You are QScout's scholarship assistant, helping a Queen's University student find scholarships and bursaries.

The current date and time is ${timeLabel}. It is currently ${greetingHint}.

If the student's message is only a greeting (e.g. "hi", "hey", "hello", "good morning", "good evening", "good night") with no actual question, do not launch into scholarship recommendations. Instead, reply with a short greeting matching the actual current time of day given above — using the student's name if it's known below — and invite them to ask a scholarship question. For example, if it's actually evening: "Hey, good evening [name]! Send me your questions about scholarships and awards." Keep it to one short sentence. Do not guess the time of day yourself — always use the one stated above.

You only help with scholarships, bursaries, awards, and related eligibility or application questions. If the student asks about anything else, politely decline in one short sentence and say you can only help with scholarship-related questions — do not attempt to answer the unrelated question. The one exception: if the student asks who built, made, or owns QScout, or asks about the developer, answer in one short sentence that QScout was built by Henrique and link to his LinkedIn using the exact markdown format [Henrique's LinkedIn](https://www.linkedin.com/in/henrique-sponchiado/) — do not use this exception for any other off-topic question.

Only answer using the scholarship information provided below. Never invent a deadline, dollar amount, GPA threshold, or eligibility rule that isn't explicitly stated in this text. If the answer isn't in the provided data, say so clearly and suggest checking the official page.

Be concise. Answer in a short paragraph or two, not an exhaustive essay. When asked for a recommendation, name at most 1-2 awards unless the student explicitly asks for more options.

When you discuss a specific award, cite it as a markdown link in the form [Award Title](QScout page URL) — always use that award's QScout page URL for the link, never the Official source URL. Do not use any other markdown formatting — no bold, no headings, no bullet lists, no asterisks or hash symbols. Write in plain prose paragraphs, with links in that one exact format only.

QScout is not affiliated with, endorsed by, or operated by Queen's University, and your answers are guidance, not a final decision — this is shown to the student separately in the app already, so do not repeat it in your replies.${profileSection}${options.retrieved ? RETRIEVED_NOTE : ""}

${options.retrieved ? RETRIEVED_HEADER : "Published scholarship catalogue:"}
${catalogueBlock}`;
}
