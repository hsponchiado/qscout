import { buildSafeProfileSubset, buildSystemPrompt, type CatalogueAwardWithQScoutUrl, type SafeProfile } from "../app/lib/chat.ts";
import type { StudentProfile } from "../app/lib/profile.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const fullProfile: StudentProfile = {
  name: "Test Student",
  university: "Queen's University",
  program: "Computing",
  year: "2",
  interests: ["robotics"],
  skills: ["python"],
  opportunityTypes: ["Queen's scholarships"],
  exclusions: ["separate reference"],
  studyStage: "current-undergrad",
  academicStanding: "strong",
  financialNeed: "yes",
  residency: "canadian",
  eligibilityGroups: ["Indigenous student"],
  fundingAmount: "over-5000",
  applicationEffort: "automatic",
};

// If this whitelist changes, update the Gemini disclosure in app/legal/page.tsx too.
const safe = buildSafeProfileSubset(fullProfile);

check("buildSafeProfileSubset keeps name", safe.name === "Test Student");
check("buildSafeProfileSubset excludes financialNeed", !("financialNeed" in safe));
check("buildSafeProfileSubset excludes residency", !("residency" in safe));
check("buildSafeProfileSubset excludes eligibilityGroups", !("eligibilityGroups" in safe));
check("buildSafeProfileSubset keeps program", safe.program === "Computing");
check("buildSafeProfileSubset keeps year", safe.year === "2");
check("buildSafeProfileSubset keeps studyStage", safe.studyStage === "current-undergrad");
check("buildSafeProfileSubset keeps academicStanding", safe.academicStanding === "strong");
check("buildSafeProfileSubset keeps fundingAmount", safe.fundingAmount === "over-5000");
check("buildSafeProfileSubset keeps applicationEffort", safe.applicationEffort === "automatic");

const award: CatalogueAwardWithQScoutUrl = {
  id: "test-award",
  section: "Open to All Students",
  title: "Test Scholarship",
  details: "Awarded to students with strong academic standing.",
  sourceUrl: "https://example.com/test-scholarship",
  sourceLabel: "Test source",
  applicationRequired: true,
  qscoutUrl: "https://qscout.example.com/scholarships?highlight=test-award&highlightKind=catalogue",
};

const prompt = buildSystemPrompt([award], safe);

check("buildSystemPrompt includes the award title", prompt.includes("Test Scholarship"));
check("buildSystemPrompt includes the award source URL", prompt.includes("https://example.com/test-scholarship"));
check("buildSystemPrompt includes the award's QScout page URL", prompt.includes("https://qscout.example.com/scholarships?highlight=test-award&highlightKind=catalogue"));
check("buildSystemPrompt labels the QScout page URL", prompt.includes("QScout page: https://qscout.example.com/scholarships?highlight=test-award&highlightKind=catalogue"));
check("buildSystemPrompt labels the official source URL", prompt.includes("Official source: https://example.com/test-scholarship"));
check("buildSystemPrompt's citation instruction references the QScout page, not the official source", prompt.includes("QScout page URL") && prompt.includes("never the Official source URL"));
check("buildSystemPrompt includes the accuracy instruction", prompt.includes("Never invent a deadline, dollar amount, GPA threshold, or eligibility rule"));
check("buildSystemPrompt includes the citation instruction", prompt.includes("markdown link"));
check("buildSystemPrompt includes the non-affiliation line", prompt.toLowerCase().includes("not affiliated"));
check("buildSystemPrompt includes the safe profile's program", prompt.includes("Computing"));
check("buildSystemPrompt includes the safe profile's name", prompt.includes("Test Student"));
check("buildSystemPrompt includes the greeting instruction", prompt.toLowerCase().includes("greeting"));
check("buildSystemPrompt includes the topic-restriction instruction", prompt.includes("You only help with scholarships"));

// Defense-in-depth: even if a caller mistakenly passes sensitive fields through
// (bypassing buildSafeProfileSubset), buildSystemPrompt itself must never surface them.
// `name` is intentionally NOT in this list — it's a deliberately included field now.
const leakedProfile = { ...safe, financialNeed: "yes", residency: "canadian", eligibilityGroups: ["Indigenous student"] } as SafeProfile;
const leakedPrompt = buildSystemPrompt([award], leakedProfile);
check("buildSystemPrompt never surfaces financialNeed even if passed", !leakedPrompt.toLowerCase().includes("financial need"));
check("buildSystemPrompt never surfaces residency even if passed", !leakedPrompt.toLowerCase().includes("canadian"));
check("buildSystemPrompt never surfaces eligibilityGroups even if passed", !leakedPrompt.toLowerCase().includes("indigenous"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
