# Calendar Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a student download a single `.ics` calendar file for a saved award's deadline, right from its card on the Saved tab.

**Architecture:** A new pure helper `buildIcsEvent` (`app/lib/ics.ts`) builds a minimal, valid RFC 5545 all-day event as plain text. `app/scholarships/page.tsx` reuses the already-existing `resolveDeadlineDate` (`app/lib/deadline.ts`) to get a real `Date`, and a small client-side download helper turns the built string into a downloaded file via a `Blob` + `<a download>` — no new dependency, no new API route.

**Tech Stack:** Next.js App Router, React 19, TypeScript. No new dependencies.

## Global Constraints

- Never invent a time-of-day — the event is all-day only, since QScout's extraction only ever produces a day (spec: Scope).
- One-time file download only — no subscribable feed, no new API route (spec: Scope).
- Per-award only, no bulk export (spec: Scope).
- `app/lib/deadline.ts`'s existing extraction/parsing, the existing email reminder flow, and the existing Saved-tab sort order are all unchanged (spec: Scope).
- The description must explicitly disclose this is QScout's best-effort extraction, not an official confirmation (spec: Design).

---

## Task 1: `buildIcsEvent` helper

**Files:**
- Create: `app/lib/ics.ts`
- Create: `scripts/check-ics.mts`

**Interfaces:**
- Produces: `export function buildIcsEvent(input: { id: string; title: string; date: Date; sourceUrl: string }): string`, exported from `app/lib/ics.ts`. Task 2 imports and calls this directly.

- [ ] **Step 1: Write the failing self-check script**

Create `scripts/check-ics.mts` (run with plain `node` — `app/lib/ics.ts` has zero cross-file imports at all, so there's nothing for Node's native TS-stripping to fail to resolve):

```ts
import { buildIcsEvent } from "../app/lib/ics.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const input = { id: "catalogue:test-award", title: "Test Award", date: new Date(2027, 2, 15), sourceUrl: "https://example.com/award" };
const ics = buildIcsEvent(input);

check("starts with BEGIN:VCALENDAR", ics.startsWith("BEGIN:VCALENDAR"));
check("ends with END:VCALENDAR", ics.trim().endsWith("END:VCALENDAR"));
check("contains a VEVENT block", ics.includes("BEGIN:VEVENT") && ics.includes("END:VEVENT"));
check("has a VERSION field", ics.includes("VERSION:2.0"));
check("has a PRODID field", ics.includes("PRODID:"));
check("has a UID field", /UID:.+/.test(ics));
check("has a DTSTAMP field in the RFC 5545 UTC format", /DTSTAMP:\d{8}T\d{6}Z/.test(ics));
check("DTSTART is an all-day VALUE=DATE for March 15, 2027", ics.includes("DTSTART;VALUE=DATE:20270315"));
check("DTEND is the day after DTSTART (March 16), not the same day", ics.includes("DTEND;VALUE=DATE:20270316"));
check("SUMMARY includes the award title", ics.includes("Test Award"));
check("DESCRIPTION references the source URL", ics.includes("https://example.com/award"));
check("description explicitly says this is not an official confirmation", /not an official confirmation/i.test(ics));

const icsAgain = buildIcsEvent(input);
const uidFirst = ics.match(/UID:([^\r\n]+)/)?.[1];
const uidSecond = icsAgain.match(/UID:([^\r\n]+)/)?.[1];
check("the same input produces the same UID on repeated calls (deterministic, not random)", Boolean(uidFirst) && uidFirst === uidSecond);

const differentAward = buildIcsEvent({ ...input, id: "catalogue:other-award" });
const uidDifferent = differentAward.match(/UID:([^\r\n]+)/)?.[1];
check("a different award id produces a different UID", uidDifferent !== uidFirst);

// Month-end rollover: DTEND crossing into the next month must resolve correctly (April 1, not "March 32").
const endOfMonth = buildIcsEvent({ ...input, date: new Date(2027, 2, 31) });
check("DTEND correctly rolls over to the next month at a month boundary", endOfMonth.includes("DTEND;VALUE=DATE:20270401"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
} else {
  console.log("\nAll checks passed.");
}
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node scripts/check-ics.mts`
Expected: FAIL — `buildIcsEvent is not a function` (or similar; the module doesn't exist yet).

- [ ] **Step 3: Write the minimal implementation**

Create `app/lib/ics.ts`:

```ts
function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

function formatIcsDate(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function formatIcsTimestamp(date: Date): string {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

// Escapes text per RFC 5545 section 3.3.11 (commas, semicolons, backslashes, newlines).
function escapeIcsText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\n/g, "\\n");
}

export function buildIcsEvent(input: { id: string; title: string; date: Date; sourceUrl: string }): string {
  const { id, title, date, sourceUrl } = input;
  const start = formatIcsDate(date);
  const end = formatIcsDate(addDays(date, 1));
  const description = escapeIcsText(
    `QScout's best-effort deadline, extracted from this award's published description -- not an official confirmation. Always confirm the real deadline on the official page: ${sourceUrl}`
  );
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//QScout//Deadline Export//EN",
    "BEGIN:VEVENT",
    `UID:${id}@qscout.app`,
    `DTSTAMP:${formatIcsTimestamp(new Date())}`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${escapeIcsText(`QScout: ${title} — deadline`)}`,
    `DESCRIPTION:${description}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}
```

- [ ] **Step 4: Run it to verify it passes**

Run: `node scripts/check-ics.mts`
Expected: every line starts with `PASS:`, final line `All checks passed.`, exit code 0.

- [ ] **Step 5: Commit**

```bash
git add app/lib/ics.ts scripts/check-ics.mts
git commit -m "feat: add buildIcsEvent for saved-scholarship deadline export"
```

---

## Task 2: "Add to calendar" on saved award cards

**Files:**
- Modify: `app/scholarships/page.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Consumes: `buildIcsEvent` from `app/lib/ics.ts` (Task 1); the already-existing `resolveDeadlineDate` from `app/lib/deadline.ts` (not new — just add it to that file's existing import line); the already-existing `savedKey(kind, id)` helper in this same file.

- [ ] **Step 1: Add imports**

In `app/scholarships/page.tsx`, change:

```ts
import { deadlineSortKey, extractDeadline } from "../lib/deadline";
```

to:

```ts
import { deadlineSortKey, extractDeadline, resolveDeadlineDate } from "../lib/deadline";
```

Add a new import for the ics helper (place it near the other `../lib/*` imports):

```ts
import { buildIcsEvent } from "../lib/ics";
```

Add `CalendarPlus` to the existing lucide-react import:

```ts
import { ArrowLeft, Bookmark, CalendarPlus, Check, ChevronDown, CircleHelp, ExternalLink, Sparkles, TriangleAlert } from "lucide-react";
```

- [ ] **Step 2: Add the shared download helper**

Add this function at module scope (top-level, alongside the existing `savedKey`/`itemKey`-style helpers already in this file — not inside any component):

```ts
function downloadDeadlineIcs(input: { id: string; title: string; date: Date; sourceUrl: string }) {
  const ics = buildIcsEvent(input);
  const blob = new Blob([ics], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${input.id.replace(/[^a-z0-9]+/gi, "-")}-deadline.ics`;
  link.click();
  URL.revokeObjectURL(url);
}
```

- [ ] **Step 3: Wire it into `ScholarshipCard`**

Inside `ScholarshipCard`, right after the existing line `const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];`, add:

```ts
const deadlineDate = deadlineText ? resolveDeadlineDate(deadlineText) : null;
```

Change:

```tsx
{deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}</p>}
```

to:

```tsx
{deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}{deadlineDate && <button type="button" className="scholarship-add-to-calendar" onClick={() => downloadDeadlineIcs({ id: savedKey("static", scholarship.id), title: scholarship.title, date: deadlineDate, sourceUrl: officialScholarshipsUrl })}><CalendarPlus size={13} />Add to calendar</button>}</p>}
```

- [ ] **Step 4: Wire it into `CatalogueCard`**

Inside `CatalogueCard`, right after the existing line `const confidence = catalogueConfidence(checklist);`, add:

```ts
const deadlineDate = deadlineText ? resolveDeadlineDate(deadlineText) : null;
```

Change:

```tsx
{deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}</p>}
```

to:

```tsx
{deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}{deadlineDate && <button type="button" className="scholarship-add-to-calendar" onClick={() => downloadDeadlineIcs({ id: savedKey("catalogue", award.id), title: award.title, date: deadlineDate, sourceUrl: award.sourceUrl })}><CalendarPlus size={13} />Add to calendar</button>}</p>}
```

- [ ] **Step 5: Add the CSS**

In `app/globals.css`, add right after the existing `.scholarship-save-deadline{...}` rule:

```css
.scholarship-add-to-calendar{align-items:center;background:var(--qc-110);border:1px solid var(--qc-97);border-radius:8px;color:var(--qc-98);cursor:pointer;display:inline-flex;font-size:11px;font-weight:700;gap:5px;margin-left:8px;padding:4px 9px}
.scholarship-add-to-calendar:hover{background:var(--qc-125)}
```

This matches the exact token combination `.scholarship-eligibility-link`/`.scholarship-check-return` already use elsewhere in this file for the same "small secondary action pill" look, so the new button looks native to the page.

- [ ] **Step 6: Verify it compiles and lints**

Run: `npm run build`
Expected: succeeds, no type errors.

Run: `npm run lint`
Expected: same 7 pre-existing warnings elsewhere in the repo, 0 new ones.

- [ ] **Step 7: Manual verification**

Run `npm run dev`, sign in, save at least one static scholarship and one live catalogue award whose published text contains a parseable deadline (check the Saved tab's existing deadline text to confirm one resolves), then:

1. Confirm "Add to calendar" appears next to the deadline text on both a static and a catalogue saved card, only when a deadline is shown.
2. Save an award whose deadline text exists but isn't cleanly parseable into a month/day (if one exists in the current catalogue) — confirm no "Add to calendar" button appears for it, while the plain deadline text still does.
3. Click "Add to calendar"; confirm a `.ics` file downloads.
4. Open the downloaded file in a text editor; confirm it has `DTSTART;VALUE=DATE:<the right day>`, `DTEND;VALUE=DATE:<the next day>`, a `SUMMARY` containing the award's title, and a `DESCRIPTION` naming this as QScout's best-effort extraction with the real source link.
5. If you have a calendar app available, import the file and confirm it shows as a correct one-day, all-day event (not zero-length, not shifted by a day) with the right title.
6. Confirm switching to a non-Saved tab (Recommended, All routes, etc.) shows no "Add to calendar" button anywhere — `deadlineText` is only populated on the Saved tab today, and this feature must not change that.
7. Check both light and dark theme; confirm the new button's colors look correct in both.

- [ ] **Step 8: Commit**

```bash
git add app/scholarships/page.tsx app/globals.css
git commit -m "feat: add \"Add to calendar\" action to saved award cards"
```

---

## Task 3: Documentation and final verification

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: nothing new — this task only documents what Tasks 1-2 built.

- [ ] **Step 1: Update `CLAUDE.md`'s "Key files" table**

Add a new row near the existing `app/lib/deadline.ts` entry:

```markdown
| `app/lib/ics.ts` | Pure builder for a single RFC 5545 `.ics` all-day calendar event from a saved award's resolved deadline — never invents a time-of-day, discloses in the event description that the deadline is QScout's best-effort extraction, not an official confirmation. Self-checked by `scripts/check-ics.mts` |
```

- [ ] **Step 2: Add a short subsection describing the feature**

Find the sentence in CLAUDE.md's "Scholarship workspace behavior" section listing the Saved tab's existing features (a Saved tab sorted by match status then best-effort deadline). Add a new bullet to that list:

```markdown
- an "Add to calendar" action on each saved award's card (Saved tab only), downloading a single `.ics` file for the award's resolved deadline as an all-day event — shown only when the deadline text resolves to an actual parseable date (`app/lib/deadline.ts`'s `resolveDeadlineDate`), never for a deadline mention QScout couldn't confidently parse; and
```

- [ ] **Step 3: Add a "Verification before handing off" checklist item**

Find the numbered list in the "Verification before handing off a change" section. Read the file to confirm the actual current last item's number (other work may have added items since this plan was written), then add a new item continuing that numbering:

```markdown
{N}. For changes to `app/lib/ics.ts`: run `node scripts/check-ics.mts`. For changes to the "Add to calendar" button itself, manually download a file from a saved award with a real deadline and open it in a text editor to confirm the `DTSTART`/`DTEND`/`SUMMARY`/`DESCRIPTION` fields are still correct.
```

- [ ] **Step 4: Full verification pass**

Run: `npm run build`
Expected: succeeds.

Run: `npm run lint`
Expected: succeeds, same pre-existing warning count as before this feature (no new warnings).

Run: `node scripts/check-ics.mts`
Expected: `All checks passed.`

Run: `git diff --check`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: document the saved-award calendar export in CLAUDE.md"
```
