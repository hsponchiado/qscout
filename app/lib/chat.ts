import type { StudentProfile } from "./profile";
import type { CatalogueAward } from "./catalogue-matching";

export type SafeProfile = Partial<Pick<StudentProfile,
  "program" | "year" | "studyStage" | "academicStanding" |
  "fundingAmount" | "applicationEffort" | "opportunityTypes" |
  "exclusions" | "interests" | "skills"
>>;

export function buildSafeProfileSubset(profile: StudentProfile): SafeProfile {
  const { program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, exclusions, interests, skills } = profile;
  return { program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, exclusions, interests, skills };
}

function formatProfileLine(label: string, value: string | string[] | undefined): string | null {
  if (!value || (Array.isArray(value) && value.length === 0)) return null;
  return `${label}: ${Array.isArray(value) ? value.join(", ") : value}`;
}

export function buildSystemPrompt(catalogue: CatalogueAward[], profile: SafeProfile): string {
  const catalogueBlock = catalogue
    .map((award) => `- ${award.title} (${award.section})\n  Source: ${award.sourceUrl}\n  Details: ${award.details}`)
    .join("\n\n");

  // Explicit whitelist, not Object.entries(profile) — this is the second line of
  // defense against sensitive fields leaking, in case a caller ever passes a
  // full StudentProfile here instead of calling buildSafeProfileSubset first.
  const profileLines = [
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

Only answer using the scholarship information provided below. Never invent a deadline, dollar amount, GPA threshold, or eligibility rule that isn't explicitly stated in this text. If the answer isn't in the provided data, say so clearly and suggest checking the official page.

Be concise. Answer in a short paragraph or two, not an exhaustive essay. When asked for a recommendation, name at most 1-2 awards unless the student explicitly asks for more options.

When you discuss a specific award, cite it as a markdown link in the form [Award Title](sourceUrl). Do not use any other markdown formatting — no bold, no headings, no bullet lists, no asterisks or hash symbols. Write in plain prose paragraphs, with links in that one exact format only.

QScout is not affiliated with, endorsed by, or operated by Queen's University, and your answers are guidance, not a final decision — this is shown to the student separately in the app already, so do not repeat it in your replies.${profileSection}

Published scholarship catalogue:
${catalogueBlock}`;
}
