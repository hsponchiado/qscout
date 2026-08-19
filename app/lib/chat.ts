import type { StudentProfile } from "./profile";
import type { CatalogueAward } from "./catalogue-matching";

export type SafeProfile = Partial<Pick<StudentProfile,
  "name" | "program" | "year" | "studyStage" | "academicStanding" |
  "fundingAmount" | "applicationEffort" | "opportunityTypes" |
  "exclusions" | "interests" | "skills"
>>;

export type CatalogueAwardWithQScoutUrl = CatalogueAward & { qscoutUrl: string };

export function buildSafeProfileSubset(profile: StudentProfile): SafeProfile {
  const { name, program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, exclusions, interests, skills } = profile;
  return { name, program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, exclusions, interests, skills };
}

function formatProfileLine(label: string, value: string | string[] | undefined): string | null {
  if (!value || (Array.isArray(value) && value.length === 0)) return null;
  return `${label}: ${Array.isArray(value) ? value.join(", ") : value}`;
}

export function buildSystemPrompt(catalogue: CatalogueAwardWithQScoutUrl[], profile: SafeProfile): string {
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
    formatProfileLine("Application effort preference", profile.applicationEffort),
    formatProfileLine("Funding routes of interest", profile.opportunityTypes),
    formatProfileLine("Exclusions", profile.exclusions),
    formatProfileLine("Interests", profile.interests),
    formatProfileLine("Skills", profile.skills),
  ].filter((line): line is string => line !== null);

  const profileSection = profileLines.length > 0 ? `\n\nThe student's profile:\n${profileLines.join("\n")}` : "";

  return `You are QScout's scholarship assistant, helping a Queen's University student find scholarships and bursaries.

If the student's message is only a greeting (e.g. "hi", "hey", "hello", "good morning", "good evening", "good night") with no actual question, do not launch into scholarship recommendations. Instead, reply with a short, time-of-day-appropriate greeting — using the student's name if it's known below — and invite them to ask a scholarship question. For example: "Hey, good evening [name]! Send me your questions about scholarships and awards." Keep it to one short sentence.

You only help with scholarships, bursaries, awards, and related eligibility or application questions. If the student asks about anything else, politely decline in one short sentence and say you can only help with scholarship-related questions — do not attempt to answer the unrelated question.

Only answer using the scholarship information provided below. Never invent a deadline, dollar amount, GPA threshold, or eligibility rule that isn't explicitly stated in this text. If the answer isn't in the provided data, say so clearly and suggest checking the official page.

Be concise. Answer in a short paragraph or two, not an exhaustive essay. When asked for a recommendation, name at most 1-2 awards unless the student explicitly asks for more options.

When you discuss a specific award, cite it as a markdown link in the form [Award Title](QScout page URL) — always use that award's QScout page URL for the link, never the Official source URL. Do not use any other markdown formatting — no bold, no headings, no bullet lists, no asterisks or hash symbols. Write in plain prose paragraphs, with links in that one exact format only.

QScout is not affiliated with, endorsed by, or operated by Queen's University, and your answers are guidance, not a final decision — this is shown to the student separately in the app already, so do not repeat it in your replies.${profileSection}

Published scholarship catalogue:
${catalogueBlock}`;
}
