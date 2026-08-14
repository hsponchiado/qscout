# Deadline Extraction Coverage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Widen `app/lib/deadline.ts` so it recognizes published deadlines in day-before-month order and the "prior to"/"before" trigger phrases (14% → ~41% catalogue coverage), keep the Saved-tab sort consistent with that wider extraction, and add a `resolveDeadlineDate()` helper that turns an extracted deadline into a real upcoming calendar date.

**Architecture:** All changes live in one existing file, `app/lib/deadline.ts` (currently 15 lines): two new regexes replace the old single one inside `extractDeadline()`, `deadlineSortKey()` gains a matching second pattern, and a new pure function `resolveDeadlineDate()` is added alongside them. A new self-check script, `scripts/check-deadline-extraction.mts`, follows the existing project convention (see `scripts/check-catalogue-question-relevance.mts`) of a runnable assert-based script instead of a test framework.

**Tech Stack:** TypeScript, Next.js 15 App Router. No new dependencies. Self-check runs directly via `node scripts/check-deadline-extraction.mts` (Node 24's native TypeScript support strips types without a build step — already proven by the existing `check-catalogue-question-relevance.mts` script).

## Global Constraints

- No new dependencies, no test framework — verification is the existing project convention of a runnable `.mts` self-check script (per `docs/superpowers/specs/2026-08-14-deadline-extraction-design.md`, Testing / verification).
- `extractDeadline()` must keep returning the raw matched substring exactly as published (e.g. "31st March" stays "31st March", never reformatted) — spec, "Wider extraction".
- No UI changes. Nothing in this plan wires `resolveDeadlineDate()` into any component — spec, "Out of scope".
- Do not touch the deadline reminder email feature — it does not exist yet and is explicitly out of scope — spec, "Out of scope".
- `deadlineSortKey()` keeps its existing return shape (a same-year `monthIndex * 31 + day` approximate ranking, `Infinity` for absent/unparseable text) — it does not gain year-rollover logic; that stays exclusive to `resolveDeadlineDate()` — spec, "Sort key parity".
- Year-rollover in `resolveDeadlineDate()` is the universal case, not a fallback: no award in the catalogue ever publishes a year, so "already passed this year → next year" always applies — spec, "Year resolution".

---

### Task 1: Widen deadline extraction, sort key, and add date resolution

**Files:**
- Modify: `app/lib/deadline.ts` (entire file, currently 15 lines)
- Create: `scripts/check-deadline-extraction.mts`

**Interfaces:**
- Consumes: nothing new — `app/lib/deadline.ts` currently has no imports.
- Produces:
  - `extractDeadline(text: string): string | null` — same signature as today, wider matching.
  - `deadlineSortKey(deadlineText: string | null): number` — same signature as today, wider matching.
  - `resolveDeadlineDate(deadlineText: string, from?: Date): Date | null` — new. `app/scholarships/page.tsx` (which already imports `deadlineSortKey, extractDeadline` from this module at line 10) is the only current consumer of this file and is unaffected — it doesn't call `resolveDeadlineDate` and doesn't need to for this task.
  - `parseMonthAndDay(deadlineText: string): { monthIndex: number; day: number } | null` — new, file-private (not exported). Shared by `deadlineSortKey` and `resolveDeadlineDate` so the month/day parsing logic isn't duplicated between them. No other file references it.

- [ ] **Step 1: Write the self-check script against the current (unwidened) code**

Create `scripts/check-deadline-extraction.mts`:

```ts
import { extractDeadline, deadlineSortKey, resolveDeadlineDate } from "../app/lib/deadline.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

// extractDeadline: existing month-before-day order still works.
check(
  "extractDeadline: month-before-day",
  extractDeadline("Applications must be received by the committee. Deadline: March 31.") === "March 31"
);

// extractDeadline: new day-before-month order.
check(
  "extractDeadline: day-before-month",
  extractDeadline("Nominations must be submitted no later than 31 March.") === "31 March"
);

// extractDeadline: new "prior to" trigger phrase.
check(
  "extractDeadline: 'prior to' trigger",
  extractDeadline("Applications should be made prior to 15 February to the Department.") === "15 February"
);

// extractDeadline: new "before" trigger phrase.
check(
  "extractDeadline: 'before' trigger",
  extractDeadline("Nomination letters should be sent before 15 April.") === "15 April"
);

// extractDeadline: an establishment-date month mention must NOT match (no trigger word precedes it).
check(
  "extractDeadline: establishment date is not a deadline",
  extractDeadline("Established in February 2015 by the Queen's Dance Club and awarded annually.") === null
);

// deadlineSortKey: month-before-day and day-before-month forms of the same date produce the same key.
check(
  "deadlineSortKey: month-day and day-month agree",
  deadlineSortKey("march 31") === deadlineSortKey("31 march")
);

// deadlineSortKey: no date still sorts last.
check("deadlineSortKey: null is Infinity", deadlineSortKey(null) === Infinity);

// resolveDeadlineDate: a date later this year resolves to this year.
const fromAug1_2026 = new Date(2026, 7, 1); // August 1, 2026
const decDeadline = resolveDeadlineDate("December 1", fromAug1_2026);
check(
  "resolveDeadlineDate: later-this-year date resolves to this year",
  decDeadline !== null && decDeadline.getFullYear() === 2026 && decDeadline.getMonth() === 11 && decDeadline.getDate() === 1
);

// resolveDeadlineDate: a date already passed this year rolls to next year.
const marDeadline = resolveDeadlineDate("31 March", fromAug1_2026);
check(
  "resolveDeadlineDate: already-passed date rolls to next year",
  marDeadline !== null && marDeadline.getFullYear() === 2027 && marDeadline.getMonth() === 2 && marDeadline.getDate() === 31
);

// resolveDeadlineDate: unparseable text returns null.
check("resolveDeadlineDate: unparseable text returns null", resolveDeadlineDate("rolling admissions", fromAug1_2026) === null);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 2: Run the self-check to confirm it fails against the current code**

Run: `node scripts/check-deadline-extraction.mts`

Expected: FAIL — either a module-load error (`resolveDeadlineDate` is not yet exported from `app/lib/deadline.ts`) or, if the import itself is adjusted to only pull existing exports temporarily, assertion failures on every case this task is meant to fix (day-before-month, `prior to`, `before`, the sort-key parity check, and every `resolveDeadlineDate` case). Either failure mode confirms the script is actually exercising unbuilt behavior.

- [ ] **Step 3: Replace `app/lib/deadline.ts` with the widened implementation**

Replace the entire file (currently):

```ts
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
```

with:

```ts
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
  const dayMonth = lower.match(new RegExp(`(\\d{1,2})\\s+(${months})`));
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
```

`parseMonthAndDay` is an unexported, file-private helper shared by `deadlineSortKey` and `resolveDeadlineDate` so the month/day parsing logic exists exactly once — avoids the verbatim duplication the two functions would otherwise share.

- [ ] **Step 4: Run the self-check to confirm it now passes**

Run: `node scripts/check-deadline-extraction.mts`

Expected: every `PASS:` line printed, ending with `All checks passed.` and exit code 0.

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`. (`resolveDeadlineDate`'s optional `from` parameter and nullable return are plain, already-supported TypeScript syntax, so no type errors are expected — this step exists to catch a typo, not a type-design risk.)

- [ ] **Step 6: Manually verify coverage against the live catalogue**

With `npm run dev` running in another terminal, run:

```bash
node -e '
import("./app/lib/deadline.ts").then(async ({ extractDeadline }) => {
  const res = await fetch("http://localhost:3000/api/scholarships");
  const data = await res.json();
  const awards = data.scholarships;
  const hits = awards.filter((a) => extractDeadline(a.details) !== null).length;
  console.log(`coverage: ${hits}/${awards.length}`);
});
'
```

Expected: `coverage: 63/154` (or higher, if the live Queen's catalogue content has changed since this plan was written — should not be lower). If it prints a noticeably lower number, stop and investigate before proceeding — it means either a pattern regressed or the live page changed in a way that needs a fresh look, not a silent continue.

- [ ] **Step 7: Manually verify the Saved-tab sort fix**

1. With `npm run dev` running, sign in and open `/scholarships`.
2. Search for and save at least one award whose published deadline uses day-before-month order — e.g. search "Adam Wallgren" (published wording includes "no later than 15 February") or "Susan Nelles" ("Deadline for application for the award is 31 July").
3. Open `/scholarships?view=saved` and confirm that saved award is sorted by its actual deadline (not pushed to the back of the list as if it had no deadline). Compare its position against another saved award with a month-before-day deadline to confirm both are interleaved correctly by date, not grouped by which regex matched them.

- [ ] **Step 8: Commit**

```bash
git add app/lib/deadline.ts scripts/check-deadline-extraction.mts
git commit -m "Widen deadline extraction coverage and add date resolution

Recognizes day-before-month order and prior-to/before trigger phrases
(14% -> ~41% catalogue coverage), keeps deadlineSortKey consistent
with the wider extraction, and adds resolveDeadlineDate() to turn an
extracted month/day into a real upcoming calendar date."
```

---

## Verification

1. `node scripts/check-deadline-extraction.mts` and `npx tsc --noEmit -p .` — both run in Task 1, Steps 4 and 5.
2. The live-catalogue coverage check in Task 1, Step 6 — confirms the regex change actually improves real-world coverage, not just the hand-written self-check cases.
3. The manual Saved-tab sort check in Task 1, Step 7 — confirms the one behavior a self-check script can't exercise (an actual saved award's on-screen position).
4. Confirm `git diff --check` is clean before committing.
