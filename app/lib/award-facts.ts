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
  /** Largest dollar figure in the published text, or null. */
  amount: number | null;
  amountBucket: AmountBucket;
  provenance: "From the published description" | "Verified on official page";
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
const valueWord = /\b(?:award|valued|value|worth|prize|bursary|scholarship|receive|each)\b/i;

/**
 * Dollar amounts from published text only. Sentences stating a threshold (minimum, at least, income,
 * GPA, average, "funding of") are skipped. Among the rest, figures in sentences that talk about the
 * award's value/prize are preferred; the largest of the chosen figures wins, so a range ("$1,000 to
 * $3,500") sits in its upper bound's bucket. Ceiling: a keyword heuristic, so a value sentence that
 * also names an unrelated larger figure could still win; "Amount varies" and no figure give null.
 */
export function parseAmount(text: string | null | undefined): number | null {
  const sentences = (text ?? "").split(/(?<=[.!?])\s+/).filter((s) => !thresholdSentence.test(s));
  const figures = (list: string[]) => list.flatMap((s) => [...s.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)/g)].map((m) => Number(m[1].replace(/,/g, "")))).filter((n) => n > 0);
  const preferred = figures(sentences.filter((s) => valueWord.test(s)));
  const all = preferred.length ? preferred : figures(sentences);
  return all.length ? Math.max(...all) : null;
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
  return { deadline, amount, amountBucket: amountBucket(amount), provenance: staticVerified ? "Verified on official page" : "From the published description" };
}

/** Open by date ascending, then Date unconfirmed, then Closed. */
export function deadlineSoonestCompare(a: DeadlineFacts, b: DeadlineFacts): number {
  const rank = (f: DeadlineFacts) => (f.status === "Open" ? 0 : f.status === "Date unconfirmed" ? 1 : 2);
  return rank(a) - rank(b) || (a.date && b.date ? a.date.getTime() - b.date.getTime() : 0);
}
