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

export const GENERAL_BURSARY_QUOTE = "By submitting a General Bursary application, you will automatically be considered for named general bursaries.";

export type ApplicationRoute = { id: "awards-separate-application-form" | "general-bursary-solus"; label: string; explanation: string; sourceQuote: string };

const separateForm = /Awards with Separate Application form/i;
const namedGeneral = /cross[- ]listed with Named General Bursaries/i;

/** The shared route an award's published text names, or null. Never guessed from anything but that text. */
export function applicationRoute(award: CatalogueAward | ScholarshipDefinition): ApplicationRoute | null {
  if (!isCatalogue(award)) {
    return award.id === "general-bursary"
      ? { id: "general-bursary-solus", label: "General Bursary application", explanation: "One application also considers you for named general bursaries. A named bursary changes only the award’s name, not its value.", sourceQuote: GENERAL_BURSARY_QUOTE }
      : null;
  }
  const quote = (re: RegExp) => catalogueRequirementSentences(award).find((s) => re.test(s));
  const form = quote(separateForm);
  if (form) return { id: "awards-separate-application-form", label: "Awards with Separate Application form", explanation: "Each award is still assessed separately; the form doesn’t guarantee more than one award.", sourceQuote: form };
  const named = quote(namedGeneral);
  if (named) return { id: "general-bursary-solus", label: "General Bursary application", explanation: "This is a named general bursary: the General Bursary application also considers you for it. A named bursary changes only the award’s name, not its value.", sourceQuote: named };
  return null;
}

/** Catalogue awards grouped by shared route id; only groups of 2+. */
export function routeGroups(awards: CatalogueAward[]): Map<string, CatalogueAward[]> {
  const groups = new Map<string, CatalogueAward[]>();
  for (const a of awards) {
    const r = applicationRoute(a);
    if (r) groups.set(r.id, [...(groups.get(r.id) ?? []), a]);
  }
  for (const [id, list] of groups) if (list.length < 2) groups.delete(id);
  return groups;
}

export type RouteContext = { route: ApplicationRoute; others: { id: string; title: string }[] };

/** The route plus the other catalogue awards sharing it (for the static General Bursary: the named bursaries). `groups` = routeGroups(catalogue), computed once per page. */
export function routeContext(award: CatalogueAward | ScholarshipDefinition, groups: Map<string, CatalogueAward[]>): RouteContext | null {
  const route = applicationRoute(award);
  if (!route) return null;
  const others = (groups.get(route.id) ?? []).filter((a) => !isCatalogue(award) || a.id !== award.id).map(({ id, title }) => ({ id, title }));
  return route.id === "general-bursary-solus" || others.length > 0 ? { route, others } : null;
}

/** Note text for the route. The verified Queen's quote is attributed to Queen's only for the static General Bursary; a catalogue award shows its own published sentence. */
export function routeNoteText({ route, others }: RouteContext): { text: string; published?: string } {
  if (route.id === "awards-separate-application-form") {
    const n = others.length;
    return { text: `Uses the ${route.label}, the same form as ${n} other ${n === 1 ? "award" : "awards"}. ${route.explanation}` };
  }
  if (route.sourceQuote === GENERAL_BURSARY_QUOTE) {
    return { text: `One application also considers you for named general bursaries (Queen’s: “${GENERAL_BURSARY_QUOTE}”). A named bursary changes only the award’s name, not its value.` };
  }
  return { published: route.sourceQuote, text: "Queen’s says a General Bursary application automatically considers you for named general bursaries; check this award’s official page for how it’s awarded." };
}
