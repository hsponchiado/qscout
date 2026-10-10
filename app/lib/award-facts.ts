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
  return { ...factsFor(next.date, today, true), others: dates.filter((c) => c !== next).map((c) => `${shortDate(c.date)} (${c.name})`).join(", ") };
}

/**
 * Dollar amounts from published text only. A range ("$1,000 to $3,500") or several figures resolve to the
 * largest, so a range sits in the bucket of its upper bound. "Amount varies" and no figure give null.
 */
export function parseAmount(text: string | null | undefined): number | null {
  const figures = [...(text ?? "").matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)/g)].map((m) => Number(m[1].replace(/,/g, ""))).filter((n) => n > 0);
  return figures.length ? Math.max(...figures) : null;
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
