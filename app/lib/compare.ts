import { awardFacts, type Award } from "./award-facts";
import { applicationTypeLabel, howToApply } from "./application-guide";
import { catalogueEligibility, catalogueEvaluation, catalogueRequirementSentences, type CatalogueAward, type ScholarshipContext } from "./catalogue-matching";
import type { AnswerValue, ScholarshipDefinition } from "./scholarships-data";

export const MAX_COMPARE = 3;
export type CompareKind = "static" | "catalogue";
export type CompareKey = { kind: CompareKind; id: string };

export const compareKey = (kind: CompareKind, id: string) => `${kind}:${id}`;
export const compareHref = (keys: string[]) => `/compare?items=${keys.map(encodeURIComponent).join(",")}`;

/**
 * Parses `kind:id,kind:id`. Dedupes, keeps the first MAX_COMPARE valid items, and reports every other
 * entry (bad kind, unknown id, over the limit) in `skipped` so the page can say so instead of hiding it.
 */
export function parseCompareItems(param: string | null | undefined, statics: ScholarshipDefinition[], catalogue: CatalogueAward[]): { items: CompareKey[]; skipped: string[] } {
  const items: CompareKey[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();
  for (const raw of (param ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    let entry = raw;
    try { entry = decodeURIComponent(raw); } catch { /* keep raw */ }
    const sep = entry.indexOf(":");
    const kind = sep > 0 ? entry.slice(0, sep) : "";
    const id = sep > 0 ? entry.slice(sep + 1) : "";
    const known = kind === "static" ? statics.some((s) => s.id === id) : kind === "catalogue" ? catalogue.some((a) => a.id === id) : false;
    if (!known) { skipped.push(raw); continue; }
    if (seen.has(`${kind}:${id}`)) continue;
    seen.add(`${kind}:${id}`);
    if (items.length >= MAX_COMPARE) { skipped.push(raw); continue; }
    items.push({ kind: kind as CompareKind, id });
  }
  return { items, skipped };
}

export type CompareColumn = {
  key: string;
  title: string;
  /** Published requirement text, unchanged. */
  requirements: string[];
  /** Per-requirement status for a signed-in student with a saved profile (catalogue only); empty otherwise. */
  statuses: { label: string; status: "Confirmed" | "Still needed" | "Not met" | "QScout can't check this" }[];
  amount: string;
  deadline: { status: string; label: string; provenance: string; note?: string };
  apply: { type: string; url: string; linkLabel: string };
  documents: string[];
};

const statusText = { confirmed: "Confirmed", unanswered: "Still needed", unmet: "Not met", "cannot-assess": "QScout can't check this" } as const;

export function buildCompareColumn(kind: CompareKind, award: Award, today: Date, personal?: { context: ScholarshipContext; answers: Record<string, AnswerValue> }): CompareColumn {
  const facts = awardFacts(award, today);
  const guide = howToApply(award);
  const isStatic = kind === "static";
  const requirements = isStatic ? (award as ScholarshipDefinition).requirements : catalogueRequirementSentences(award as CatalogueAward);
  const statuses = !isStatic && personal?.context.hasProfile
    ? (catalogueEvaluation(award as CatalogueAward, personal.context, personal.answers).status === "not-eligible" ? [] : catalogueEligibility(award as CatalogueAward, personal.context, personal.answers).requirements.map((r) => ({ label: r.label, status: statusText[r.status] })))
    : [];
  return {
    key: compareKey(kind, award.id),
    title: award.title,
    requirements,
    statuses,
    amount: isStatic ? (award as ScholarshipDefinition).value : facts.amount === null ? "Amount not published" : `$${facts.amount.toLocaleString("en-CA")}`,
    deadline: { status: facts.deadline.status, label: facts.deadline.label, provenance: facts.provenance, note: facts.deadline.note },
    apply: { type: applicationTypeLabel[guide.type], url: guide.destination.url, linkLabel: guide.destination.label },
    documents: guide.documents.map((d) => d.label),
  };
}
