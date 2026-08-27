import { catalogueRequirementSentences, type CatalogueAward } from "./catalogue-matching";
import type { ScholarshipDefinition } from "./scholarships-data";

export type TeaserCard = {
  title: string;
  blurb: string;
  value?: string;
};

export function buildTeaserCards(staticAwards: ScholarshipDefinition[], liveAwards: CatalogueAward[]): TeaserCard[] {
  const fromStatic: TeaserCard[] = staticAwards.map((award) => ({
    title: award.title,
    blurb: award.summary,
    value: /^\$|\d/.test(award.value) ? award.value : undefined,
  }));
  const fromLive: TeaserCard[] = liveAwards.map((award) => ({
    title: award.title,
    blurb: catalogueRequirementSentences(award)[0] ?? award.details,
  }));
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
