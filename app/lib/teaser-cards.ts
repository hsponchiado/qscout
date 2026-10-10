import { catalogueRequirementSentences, type CatalogueAward } from "./catalogue-matching";
import type { ScholarshipDefinition } from "./scholarships-data";
import { awardFacts } from "./award-facts";
import { applicationType, applicationTypeLabel } from "./application-guide";

export type TeaserCard = {
  title: string;
  blurb: string;
  value?: string;
  deadline: string;
  applicationType: string;
  /** Remaining published text (donor history etc.), shown under "About this award". */
  about?: string;
};

export function buildTeaserCards(staticAwards: ScholarshipDefinition[], liveAwards: CatalogueAward[], today: Date = new Date()): TeaserCard[] {
  const fromStatic: TeaserCard[] = staticAwards.map((award) => ({
    title: award.title,
    blurb: award.summary,
    value: /^\$|\d/.test(award.value) ? award.value : undefined,
    deadline: awardFacts(award, today).deadline.label,
    applicationType: applicationTypeLabel[applicationType(award)],
  }));
  const fromLive: TeaserCard[] = liveAwards.map((award) => {
    const sentences = catalogueRequirementSentences(award);
    const facts = awardFacts(award, today);
    return {
      title: award.title,
      blurb: sentences[0] ?? award.details,
      // Largest figure in the published text; "Up to" because a range reports its upper bound.
      value: facts.amount === null ? undefined : `Up to $${facts.amount.toLocaleString("en-CA")}`,
      deadline: facts.deadline.label,
      applicationType: applicationTypeLabel[applicationType(award)],
      about: sentences.slice(1).join(" ") || undefined,
    };
  });
  return [...fromStatic, ...fromLive];
}

export function pickRandomTeaserCards(cards: TeaserCard[], count: number): TeaserCard[] {
  const shuffled = [...cards];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, Math.min(count, shuffled.length));
}
