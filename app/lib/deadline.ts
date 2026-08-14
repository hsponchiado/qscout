const monthOrder = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const months = monthOrder.join("|");
const triggers = "deadline|due|no later than|prior to|before|by";

const monthDayPattern = new RegExp(`(?:${triggers})\\s*:?\\s*((?:${months})\\s+\\d{1,2}(?!\\d)(?:st|nd|rd|th)?)`, "i");
const dayMonthPattern = new RegExp(`(?:${triggers})\\s*:?\\s*(\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${months}))`, "i");

export function extractDeadline(text: string): string | null {
  return text.match(monthDayPattern)?.[1] ?? text.match(dayMonthPattern)?.[1] ?? null;
}

function parseMonthAndDay(deadlineText: string): { monthIndex: number; day: number } | null {
  const lower = deadlineText.toLowerCase();
  const monthDay = lower.match(new RegExp(`(${months})\\s+(\\d{1,2})`));
  const dayMonth = lower.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(${months})`))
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

export function resolveDeadlineDate(deadlineText: string, from: Date = new Date()): Date | null {
  const parsed = parseMonthAndDay(deadlineText);
  if (!parsed) return null;
  const startOfToday = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let candidate = new Date(from.getFullYear(), parsed.monthIndex, parsed.day);
  if (candidate < startOfToday) candidate = new Date(from.getFullYear() + 1, parsed.monthIndex, parsed.day);
  return candidate;
}
