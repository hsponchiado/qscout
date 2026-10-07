const monthOrder = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const months = monthOrder.join("|");
// "before"/"by" are weaker signals than "deadline"/"due"/"no later than"/"prior to" and can
// misfire on non-deadline "before X" phrasing (e.g. eligibility cutoffs). Accepted tradeoff.
const triggers = "deadline|due|no later than|prior to|before|by";

const monthDayPattern = new RegExp(`\\b(?:${triggers})\\b\\s*:?\\s*((?:${months})\\s+\\d{1,2}(?!\\d)(?:st|nd|rd|th)?)`, "i");
const dayMonthPattern = new RegExp(`\\b(?:${triggers})\\b\\s*:?\\s*(\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${months}))`, "i");
const parseMonthDayPattern = new RegExp(`(${months})\\s+(\\d{1,2})(?!\\d)`);
const parseDayMonthPattern = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(${months})`);

export function extractDeadline(text: string): string | null {
  const monthDayMatch = text.match(monthDayPattern);
  const dayMonthMatch = text.match(dayMonthPattern);
  if (!monthDayMatch) return dayMonthMatch?.[1] ?? null;
  if (!dayMonthMatch) return monthDayMatch[1];
  return (monthDayMatch.index! <= dayMonthMatch.index! ? monthDayMatch : dayMonthMatch)[1];
}

function parseMonthAndDay(deadlineText: string): { monthIndex: number; day: number } | null {
  const lower = deadlineText.toLowerCase();
  const monthDay = lower.match(parseMonthDayPattern);
  const dayMonth = lower.match(parseDayMonthPattern);
  const monthName = monthDay?.[1] ?? dayMonth?.[2];
  const day = Number(monthDay?.[2] ?? dayMonth?.[1]);
  if (!monthName || !day) return null;
  const monthIndex = monthOrder.indexOf(monthName);
  if (monthIndex === -1) return null;
  return { monthIndex, day };
}

export function deadlineSortKey(deadlineText: string | null): number {
  if (!deadlineText) return Infinity;
  const parsed = parseMonthAndDay(deadlineText);
  return parsed ? parsed.monthIndex * 31 + parsed.day : Infinity;
}

// Queen's awards run on an academic-year cycle (September to August), so a deadline counts as
// passed once this academic year's occurrence is behind us, and it reopens on September 1.
// Unlike resolveDeadlineDate, this never rolls a passed date forward to next year.
export function isDeadlinePassed(deadlineText: string | null, today: Date = new Date()): boolean {
  const deadline = academicYearDeadline(deadlineText, today);
  if (!deadline) return false;
  return deadline < new Date(today.getFullYear(), today.getMonth(), today.getDate());
}

// This academic year's occurrence of the deadline (local midnight), even if it already passed.
export function academicYearDeadline(deadlineText: string | null, today: Date = new Date()): Date | null {
  if (!deadlineText) return null;
  const parsed = parseMonthAndDay(deadlineText);
  if (!parsed) return null;
  const academicYearStart = today.getMonth() >= 8 ? today.getFullYear() : today.getFullYear() - 1;
  const year = parsed.monthIndex >= 8 ? academicYearStart : academicYearStart + 1;
  return new Date(year, parsed.monthIndex, parsed.day);
}

// Returns local midnight on the deadline day (not end-of-day) — matters for anything that
// later schedules reminders off this value.
export function resolveDeadlineDate(deadlineText: string, from: Date = new Date()): Date | null {
  const parsed = parseMonthAndDay(deadlineText);
  if (!parsed) return null;
  const startOfToday = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let candidate = new Date(from.getFullYear(), parsed.monthIndex, parsed.day);
  if (candidate < startOfToday) candidate = new Date(from.getFullYear() + 1, parsed.monthIndex, parsed.day);
  return candidate;
}
