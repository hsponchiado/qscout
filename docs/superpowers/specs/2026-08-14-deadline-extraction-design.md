# Deadline extraction coverage design

## Problem

`extractDeadline()` in `app/lib/deadline.ts` looks for one pattern only: a trigger word (`deadline`, `due`, `no later than`, `by`) immediately followed by a month name and day (`March 31`). Checked against the live catalogue (154 awards from `/api/scholarships`), this matches only 21 awards (~14%).

Two whole categories of real, published deadlines are missed entirely because the current pattern assumes month-before-day:

- **Day-before-month order** — "no later than 31 March", "due 15 February". None of these match today, even though the word "deadline"/"due"/"no later than" is right there. Recovers 36 awards.
- **"prior to" / "before" as trigger phrases** — "applications... prior to 15 April", "should be received... before 15 February". Recovers 6 more awards.

Together these bring coverage to 63/154 (~41%) with no new architecture, just a wider match. The remaining ~59% either give no date at all in the published text ("varies", "see award details") or describe something else entirely near a month name (most commonly the award's *establishment* date, e.g. "Established in February 2015..." — which the current trigger-word requirement already correctly avoids matching, and the wider patterns preserve that same guard).

Separately, every award's published deadline text omits the year entirely — confirmed on all 154 live awards, not a rare exception. Anything that wants to reason about "how many days until this deadline" (a future reminder feature, a "days left" badge, deadline-aware sorting) needs a way to turn "March 31" into an actual upcoming calendar date, and none exists today.

## Scope

**In scope:**
- Widen `extractDeadline()` in `app/lib/deadline.ts` to also match day-before-month order and the `prior to` / `before` trigger phrases, in addition to the existing month-before-day and `deadline`/`due`/`no later than`/`by` coverage.
- Add `resolveDeadlineDate(deadlineText, from?)`, a new pure function in the same file that parses an already-extracted deadline string (either date order) and returns the next real `Date` on or after `from` (defaults to `new Date()`), rolling into next year if that month/day has already passed. Returns `null` if the text can't be parsed.
- Widen `deadlineSortKey()` in the same file to also parse day-before-month text. It has the identical month-before-day-only limitation as the old `extractDeadline()`, and it drives the Saved tab's deadline sort (`app/scholarships/page.tsx:203`) — without this fix, an award recovered by the wider `extractDeadline()` would show a correct deadline on its card but still sort to the back as if it had none, a visible inconsistency caused directly by this change.
- A small assert-based self-check covering both date orders, the new trigger phrases, a non-match, and a year-rollover case.

**Out of scope:**
- Any UI change. Nothing wires `resolveDeadlineDate` into the Saved tab, cards, or eligibility page yet (e.g. no "X days left" badge). That's a natural follow-on but a separate, explicit ask.
- The deadline reminder email feature itself — this project is a prerequisite for it, not part of it.
- A dedicated fixture-based test suite tracking coverage over time — explicitly declined in favor of keeping this change small; the self-check below is a minimal correctness check, not a coverage-tracking suite.
- Recovering the remaining ~59% of awards with no extractable deadline. Most of these genuinely publish no date, or point to an external site/portal for details; inventing one would violate the project's "never invent a deadline" principle. Improving on this further (e.g. flagging "see official page for deadline" awards distinctly) is out of scope here.

## Design

### Wider extraction

Replace the single regex with two, sharing an extended trigger-word alternation and both date orders:

```ts
const months = "january|february|march|april|may|june|july|august|september|october|november|december";
const triggers = "deadline|due|no later than|prior to|before|by";

const monthDayPattern = new RegExp(
  `(?:${triggers})\\s*:?\\s*((?:${months})\\s+\\d{1,2}(?!\\d)(?:st|nd|rd|th)?)`,
  "i"
);
const dayMonthPattern = new RegExp(
  `(?:${triggers})\\s*:?\\s*(\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${months}))`,
  "i"
);

export function extractDeadline(text: string): string | null {
  return text.match(monthDayPattern)?.[1] ?? text.match(dayMonthPattern)?.[1] ?? null;
}
```

`extractDeadline` keeps returning the raw matched substring exactly as published (e.g. "31st March" stays "31st March", not reformatted to "March 31") — consistent with the rest of the app quoting exact source wording rather than normalizing it. The month-day pattern is checked first, then day-month; since a given sentence only uses one order, there's no real ordering conflict between the two.

### Date resolution

```ts
export function resolveDeadlineDate(deadlineText: string, from: Date = new Date()): Date | null {
  const lower = deadlineText.toLowerCase();
  const monthDay = lower.match(new RegExp(`(${months})\\s+(\\d{1,2})`));
  const dayMonth = lower.match(new RegExp(`(\\d{1,2})\\s+(${months})`));
  const monthName = monthDay?.[1] ?? dayMonth?.[2];
  const day = Number(monthDay?.[2] ?? dayMonth?.[1]);
  if (!monthName || !day) return null;
  const monthIndex = monthOrder.indexOf(monthName);
  if (monthIndex === -1) return null;

  const startOfToday = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let candidate = new Date(from.getFullYear(), monthIndex, day);
  if (candidate < startOfToday) candidate = new Date(from.getFullYear() + 1, monthIndex, day);
  return candidate;
}
```

Reuses the `monthOrder` array already in `deadline.ts`. Takes `deadlineText` — the exact string `extractDeadline` returned — and re-parses it locally rather than requiring a caller to track which pattern matched. `from` defaults to the current date but is a parameter so callers (and the self-check) can pass a fixed date deterministically.

**Year rollover:** since no award ever publishes a year, "the month/day has already passed this year → assume next year" is the universal rule, not a fallback for an edge case. A deadline that is today counts as still upcoming (`candidate < startOfToday`, not `<=`).

**Invalid day-of-month (e.g. leap years):** a "February 29" deadline in a non-leap year, or any other day number that doesn't exist in that month, rolls forward via native `Date` normalization (e.g. `new Date(2027, 1, 29)` becomes March 1, 2027). Not worth special-casing — no award in the current catalogue publishes an invalid day-of-month, and the failure mode if one ever did is a one-day drift, not a crash or silently wrong year.

### Sort key parity

`deadlineSortKey()` currently only matches `(month)\s+(day)`. Widen it to also try `(day)\s+(month)`, mirroring `extractDeadline`'s two-pattern approach, so it can score every deadline string `extractDeadline` is now capable of returning:

```ts
export function deadlineSortKey(deadlineText: string | null): number {
  if (!deadlineText) return Infinity;
  const lower = deadlineText.toLowerCase();
  const monthDay = lower.match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})/);
  const dayMonth = lower.match(/(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)/);
  const monthName = monthDay?.[1] ?? dayMonth?.[2];
  const day = Number(monthDay?.[2] ?? dayMonth?.[1]);
  if (!monthName || !day) return Infinity;
  const monthIndex = monthOrder.indexOf(monthName);
  return monthIndex * 31 + day;
}
```

This keeps its existing return shape (a same-year `monthIndex * 31 + day` ranking, `Infinity` for unparseable/absent text) — it is a same-year approximate ordering already, not a real date, so no year-rollover logic belongs here; that concern is what `resolveDeadlineDate` is for.

## Testing / verification

- Add a small assert-based self-check at `scripts/check-deadline-extraction.mts`, matching the existing convention set by `scripts/check-catalogue-question-relevance.mts` (run with `node scripts/check-deadline-extraction.mts`). Covers: `extractDeadline` on a month-day sentence, a day-month sentence, a `prior to` sentence, a `before` sentence, and a sentence with no deadline (returns `null`); `resolveDeadlineDate` on a date later this year (resolves this year), a date already passed this year (resolves next year), and an unparseable string (returns `null`); `deadlineSortKey` on a month-day string and a day-month string (both resolve to the same key for the same calendar date, e.g. `"march 31"` and `"31 march"` produce an equal sort key).
- Manually verify against the live catalogue: fetch `/api/scholarships`, run the updated `extractDeadline` over every award's `details`, and confirm total coverage lands at 63/154 (or higher if catalogue content has changed since this spec was written) with no new false positives among awards whose only month mention is an establishment date (e.g. "Established in February 2015...").
- Manually load `/scholarships?view=saved` with at least one saved award whose deadline is published in day-before-month order, and confirm it now sorts by that deadline instead of falling to the back of the list.
