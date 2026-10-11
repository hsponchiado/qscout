// Pure helpers for /scholarships' URL-driven detail panel (`?award=<kind>:<id>`) and the compact
// row's audience line. No React, no window, so scripts/check-award-route.mts can import it.
import { catalogueRequirementSentences, type CatalogueAward } from "./catalogue-matching";

export type AwardKind = "static" | "catalogue";
export type AwardKey = { kind: AwardKind; id: string };

/** `static:<id>` / `catalogue:<id>` → key; anything else (missing, bad kind, empty id) → null. */
export function parseAwardParam(value: string | null | undefined): AwardKey | null {
  if (!value) return null;
  const sep = value.indexOf(":");
  const kind = value.slice(0, sep);
  const id = value.slice(sep + 1).trim();
  if (sep <= 0 || !id || (kind !== "static" && kind !== "catalogue")) return null;
  return { kind, id };
}

/** The current URL's search with `award` set (or removed when key is null); every other param is kept as-is. */
export function awardHref(currentSearch: string | URLSearchParams, key: string | null, pathname = "/scholarships"): string {
  const params = new URLSearchParams(currentSearch);
  if (key) params.set("award", key); else params.delete("award");
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

const ELIGIBILITY_PHRASE = /\b(?:awarded|open to|available to|given to|granted to)\b/i;
const STUDENT = /\bstudents?\b/i;
const HISTORY_LEAD = /^(?:established|founded|sponsored|endowed|created|donated)\b/i;

/**
 * One published sentence saying who the award is for, or null. Picks the first requirement sentence
 * that names students alongside an eligibility verb ("awarded to", "open to", ...). When that sentence
 * opens with donor history ("Established in 2003 by ... and awarded on the basis of ..."), it is cut to
 * start at that verb so the row shows the audience, not the history. Never paraphrases or invents.
 */
export function catalogueAudience(award: CatalogueAward): string | null {
  const sentence = catalogueRequirementSentences(award).find((s) => STUDENT.test(s) && ELIGIBILITY_PHRASE.test(s));
  if (!sentence) return null;
  const trimmed = sentence.trim();
  if (!HISTORY_LEAD.test(trimmed)) return trimmed;
  const at = trimmed.search(ELIGIBILITY_PHRASE);
  const rest = trimmed.slice(at);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
