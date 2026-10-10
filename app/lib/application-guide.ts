import { catalogueApplicationChecklist, catalogueRequirementSentences, type CatalogueAward } from "./catalogue-matching";
import type { ScholarshipDefinition } from "./scholarships-data";

export type ApplicationType = "automatic" | "nomination" | "application" | "unknown";

export const GENERIC_SOURCE_URL = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";
export const GENERIC_SOURCE_LABEL = "Queen’s Scholarships & Awards page";

export const applicationTypeLabel: Record<ApplicationType, string> = {
  automatic: "No application needed",
  application: "Apply",
  nomination: "Nomination required",
  unknown: "Check the official page",
};

export type HowToApply = {
  type: ApplicationType;
  destination: { url: string; label: string };
  /** Only instructions published for this award; empty when none are published. */
  steps: string[];
  /** Static: curated labels. Catalogue: materials whose keywords appear in the award text, with the quoted sentence. */
  documents: { label: string; evidence?: string }[];
  nextAction: string;
  /** True when steps come from the official page text rather than being absent. */
  verified: boolean;
};

const isCatalogue = (award: CatalogueAward | ScholarshipDefinition): award is CatalogueAward => "details" in award;

// A sentence that tells the applicant to apply, as opposed to a nominator to nominate.
// "Awards with Separate Application form" is excluded: it appears alongside nomination letters too.
const studentApply = /\bto apply\b(?!.*separate application form)|\bletters? of application\b|\bstudents? should apply\b|\bapplications? (?:are to be|should be|must be) (?:made|submitted)\b|\bor by application\b|\binstructions for application\b/i;
const nominationWording = /\bnominat/i;
// Descriptive selection sentences only: recipients/winners as subject, passive chosen/selected, or "selection is made". Imperatives to the applicant still count.
const notAStep = /^(?:recipients?|winners?)\b|\b(?:are|is|will be|may be)\s+(?:chosen|selected)\b|\bselection (?:is|will be) made\b/i;
const instructionWording = /\bto apply\b|\bsubmit(?:ted)?\b|\bapplications? (?:are to|should|must|can)\b|\bnominations? (?:forms?|letters?|may|should|must)\b|\bletters? of (?:application|nomination)\b|\binstructions for application\b|\bapplication forms?\b/i;

const instruction = { test: (s: string) => instructionWording.test(s) && !notAStep.test(s) };

export function applicationType(award: CatalogueAward | ScholarshipDefinition): ApplicationType {
  if (!isCatalogue(award)) return award.applicationType ?? "application";
  // applicationRequired comes from which official page section (automatic vs. application required) listed the award.
  if (!award.applicationRequired) return "automatic";
  const sentences = catalogueRequirementSentences(award);
  if (sentences.some((s) => studentApply.test(s))) return "application";
  if (sentences.some((s) => nominationWording.test(s))) return "nomination";
  return sentences.some((s) => instruction.test(s)) ? "application" : "unknown";
}

const defaultNext: Record<ApplicationType, string> = {
  automatic: "No application needed. Open the official page to confirm",
  application: "Open the official page for application instructions",
  nomination: "Open the official page for nomination instructions",
  unknown: "Open the official page for application instructions",
};

export function howToApply(award: CatalogueAward | ScholarshipDefinition): HowToApply {
  const type = applicationType(award);
  if (isCatalogue(award)) {
    const steps = type === "automatic" ? [] : catalogueRequirementSentences(award).filter((s) => instruction.test(s)).slice(0, 4);
    return {
      type,
      destination: { url: award.sourceUrl, label: award.sourceLabel || GENERIC_SOURCE_LABEL },
      steps,
      documents: type === "automatic" ? [] : catalogueApplicationChecklist(award).map(({ label, evidence }) => ({ label, evidence })),
      nextAction: steps.length > 0 ? "Follow the published steps, then confirm on the official page" : defaultNext[type],
      verified: steps.length > 0,
    };
  }
  // Curated steps come from a fetched official page; otherwise the award's own published application text is the instruction.
  const steps = award.steps ?? (type === "automatic" || !award.application ? [] : [award.application]);
  return {
    type,
    destination: { url: award.sourceUrl ?? GENERIC_SOURCE_URL, label: award.sourceLabel ?? GENERIC_SOURCE_LABEL },
    steps,
    documents: (award.documents ?? []).map((label) => ({ label })),
    nextAction: steps.length > 0 ? "Follow the steps above, then confirm on the official page" : defaultNext[type],
    verified: (award.steps?.length ?? 0) > 0,
  };
}
