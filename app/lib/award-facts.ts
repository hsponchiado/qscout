import { academicYearDeadline, extractDeadline } from "./deadline";
import { howToApply } from "./application-guide";
import type { CatalogueAward } from "./catalogue-matching";
import type { ScholarshipDefinition } from "./scholarships-data";

export type DeadlineStatus = "Open" | "Closed" | "Date unconfirmed";
export type AmountBucket = "under-1000" | "1000-5000" | "over-5000" | "not-published";
export type Award = CatalogueAward | ScholarshipDefinition;

export const amountBucketLabel: Record<AmountBucket, string> = {
  "under-1000": "Under $1,000",
  "1000-5000": "$1,000–$5,000",
  "over-5000": "Over $5,000",
  "not-published": "Amount not published",
};

export type DeadlineFacts = {
  status: DeadlineStatus;
  /** e.g. "Oct 31 · 2026–27 cycle"; "Date unconfirmed" when no published date could be parsed. */
  label: string;
  /** The date this status was judged against (local midnight), null when unconfirmed. */
  date: Date | null;
  /** True only for dates read from an official page by hand (General Bursary), never for parsed text. */
  verified: boolean;
  /** Other verified cycles, for display only. */
  others?: string;
  /** Shown when Closed and the next window is known from verified facts. */
  note?: string;
};

export type AwardFacts = {
  deadline: DeadlineFacts;
  /** Largest dollar figure in the published text, or null. Filter/bucket only, never displayed. */
  amount: number | null;
  /** The value to display: a static award's published value phrase, else amountDisplay, else "Amount not published". */
  amountLabel: string;
  amountBucket: AmountBucket;
  provenance: "From the published description" | "Verified on official page" | "How to apply verified on official page";
};

// Verified on the official General Bursary page (fetched 2026-10-09). month is 0-based.
const GENERAL_BURSARY_CYCLES = [
  { month: 9, day: 31, name: "Fall" },
  { month: 1, day: 15, name: "Winter" },
  { month: 7, day: 4, name: "Summer" },
];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Academic year (Sept to Aug) containing the date, e.g. "2026–27 cycle". */
export function cycleLabel(date: Date): string {
  const start = date.getMonth() >= 8 ? date.getFullYear() : date.getFullYear() - 1;
  return `${start}–${String(start + 1).slice(-2)} cycle`;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const shortDate = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;

function factsFor(date: Date | null, today: Date, verified: boolean): DeadlineFacts {
  if (!date) return { status: "Date unconfirmed", label: "Date unconfirmed", date: null, verified: false };
  return { status: date < startOfDay(today) ? "Closed" : "Open", label: `${shortDate(date)} · ${cycleLabel(date)}`, date, verified };
}

function generalBursaryDeadline(today: Date): DeadlineFacts {
  const yearStart = today.getMonth() >= 8 ? today.getFullYear() : today.getFullYear() - 1;
  const dates = GENERAL_BURSARY_CYCLES.map((c) => ({ ...c, date: new Date(c.month >= 8 ? yearStart : yearStart + 1, c.month, c.day) }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  const next = dates.find((c) => c.date >= startOfDay(today)) ?? dates[dates.length - 1];
  const afterAll = next.date < startOfDay(today);
  const note = afterAll ? "Closed · next application opens early September (deadline Oct 31)" : undefined;
  return { ...factsFor(next.date, today, true), note, others: dates.filter((c) => c !== next).map((c) => `${shortDate(c.date)} (${c.name})`).join(", ") };
}

// Sentences that state a threshold or condition rather than the award's value.
const thresholdSentence = /\b(?:minimum|at least|income|gpa|average|no more than|not exceed)\b|\bfunding of\b/i;
// Sentences describing a funder's total across many awards, not one student's award.
const aggregateSentence = /\bdistribut\w*\b|\bacross (?:all|its)\b/i;
const valueWord = /\b(?:award|valued|value|worth|prize|bursary|scholarship|receive|each)\b/i;
const dollar = /\$\s?(\d[\d,]*(?:\.\d+)?)/g;

/** The value-bearing sentences of published text and the dollar figures in them. */
function valueFigures(text: string | null | undefined): { sentences: string[]; figures: number[] } {
  const usable = (text ?? "").split(/(?<=[.!?])\s+/).filter((s) => !thresholdSentence.test(s) && !aggregateSentence.test(s));
  const figures = (list: string[]) => list.flatMap((s) => [...s.matchAll(dollar)].map((m) => Number(m[1].replace(/,/g, "")))).filter((n) => n > 0);
  const preferredSentences = usable.filter((s) => valueWord.test(s));
  const preferred = figures(preferredSentences);
  return preferred.length ? { sentences: preferredSentences, figures: preferred } : { sentences: usable, figures: figures(usable) };
}

/**
 * Largest dollar figure in published text, for the amount filter and relevance bucket only (a range sits
 * in its upper bound's bucket). Threshold sentences (minimum, at least, income, GPA, average, "funding of")
 * and funder-wide totals ("distributes over $400,000 annually across all ...") are skipped; figures in
 * sentences about the award's value are preferred. Ceiling: a keyword heuristic. Never display this as
 * the award's value -- use amountDisplay.
 */
export function parseAmount(text: string | null | undefined): number | null {
  const { figures } = valueFigures(text);
  return figures.length ? Math.max(...figures) : null;
}

/**
 * What to show as the award's value: "$X" only when exactly one distinct figure is published; a published
 * range verbatim ("$1,000 to $3,500"); otherwise "See published amount". null when no figure is published.
 */
export function amountDisplay(text: string | null | undefined): string | null {
  const { sentences, figures } = valueFigures(text);
  const distinct = [...new Set(figures)];
  if (distinct.length === 0) return null;
  if (distinct.length === 1) return `$${distinct[0].toLocaleString("en-CA")}`;
  return sentences.join(" ").match(/\$\s?\d[\d,]*(?:\.\d+)?\s*(?:to|–|—|-)\s*\$\s?\d[\d,]*(?:\.\d+)?/)?.[0] ?? "See published amount";
}

export function amountBucket(amount: number | null): AmountBucket {
  if (amount === null) return "not-published";
  return amount < 1000 ? "under-1000" : amount <= 5000 ? "1000-5000" : "over-5000";
}

const isStatic = (award: Award): award is ScholarshipDefinition => !("details" in award);

export function awardFacts(award: Award, today: Date = new Date()): AwardFacts {
  // Only static awards carry hand-verified steps; a catalogue award's steps are just its own published text.
  const staticVerified = isStatic(award) && howToApply(award).verified;
  const amount = parseAmount(isStatic(award) ? award.value : award.details);
  const text = isStatic(award) ? `${award.application} ${award.requirements.join(" ")}` : award.details;
  const deadline = isStatic(award) && award.id === "general-bursary"
    ? generalBursaryDeadline(today)
    : factsFor(academicYearDeadline(extractDeadline(text), today), today, false);
  const amountLabel = isStatic(award) ? award.value : amountDisplay(award.details) ?? "Amount not published";
  return { deadline, amount, amountLabel, amountBucket: amountBucket(amount), // Only a hand-verified deadline earns the unqualified label; verified steps alone say so.
    provenance: deadline.verified ? "Verified on official page" : staticVerified ? "How to apply verified on official page" : "From the published description" };
}

/** Open by date ascending, then Date unconfirmed, then Closed. */
export function deadlineSoonestCompare(a: DeadlineFacts, b: DeadlineFacts): number {
  const rank = (f: DeadlineFacts) => (f.status === "Open" ? 0 : f.status === "Date unconfirmed" ? 1 : 2);
  return rank(a) - rank(b) || (a.date && b.date ? a.date.getTime() - b.date.getTime() : 0);
}
