const monthOrder = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export function extractDeadline(text: string): string | null {
  const match = text.match(/(?:deadline|due|no later than|by)\s*:?\s*((?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?!\d)(?:st|nd|rd|th)?)/i);
  return match ? match[1] : null;
}

export function deadlineSortKey(deadlineText: string | null): number {
  if (!deadlineText) return Infinity;
  const match = deadlineText.toLowerCase().match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})/);
  if (!match) return Infinity;
  const monthIndex = monthOrder.indexOf(match[1]);
  const day = Number(match[2]);
  return monthIndex * 31 + day;
}
