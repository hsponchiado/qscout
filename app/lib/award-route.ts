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
// "First preference will be given to ..." names a tie-breaker, not who may apply.
const PREFERENCE = /\bpreference\b|\bconsideration will be given\b/i;
const HISTORY_LEAD = /^(?:established|founded|sponsored|endowed|created|donated|last revised)\b/i;

/**
 * One published sentence saying who the award is for, or null. Picks the first requirement sentence
 * that names students alongside an eligibility verb ("awarded to", "open to", ...), skipping
 * preference clauses. A sentence that opens with donor history ("Established in 2003 by ... and
 * awarded ...") or is a split-off fragment (the splitter breaks after degree abbreviations, leaving
 * "1945 and awarded ...") is cut to start at that verb, so the row shows the audience, not the history.
 * Never paraphrases or invents: the result is always a substring of the published text.
 */
export function catalogueAudience(award: CatalogueAward): string | null {
  // Re-join pieces the shared splitter broke off after a degree abbreviation ("B.Sc." | "1945 and
  // awarded ...", "B.Sc." | "degrees respectively ..."): a real sentence starts with a capital.
  const sentences: string[] = [];
  for (const piece of catalogueRequirementSentences(award).map((s) => s.trim())) {
    if (sentences.length && !/^[A-Z]/.test(piece)) sentences[sentences.length - 1] += ` ${piece}`;
    else sentences.push(piece);
  }
  const sentence = sentences.find((s) => STUDENT.test(s) && ELIGIBILITY_PHRASE.test(s) && !PREFERENCE.test(s));
  if (!sentence) return null;
  if (/^[A-Z]/.test(sentence) && !HISTORY_LEAD.test(sentence)) return sentence;
  const rest = sentence.slice(sentence.search(ELIGIBILITY_PHRASE));
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
