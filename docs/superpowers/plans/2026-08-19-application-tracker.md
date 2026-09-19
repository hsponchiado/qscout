# Application Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let students track a self-reported application status (Not started / In progress / Submitted / Awarded / Not awarded) for each scholarship they've saved, surface it on the existing Saved tab, and use it to sharpen the existing deadline reminder emails.

**Architecture:** Extends the existing `saved_scholarships` Supabase table with an `application_status` column (same idempotent-migration pattern already used for `reminder_sent_at`). The Saved tab gains a status dropdown per card and a status-aware sort order. The existing one-shot deadline reminder pipeline (`app/api/cron/deadline-reminders/route.ts`) stops firing for awards already `submitted`/`awarded`/`not-awarded`, and escalates its copy for `not-started` awards.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Supabase.

## Global Constraints

- Status is only trackable for scholarships already Saved — no status control anywhere outside the Saved tab.
- No new route or page. Everything lives on the existing `/scholarships` Saved tab.
- Status is entirely self-reported by the student — QScout has no way to verify an application was actually submitted with Queen's, and nothing in the UI or copy should imply otherwise.
- The reminder-escalation logic only ever applies to `catalogue`-kind saved awards, matching the existing reminder pipeline's own boundary (static scholarships don't have machine-extractable deadlines and are already excluded from it).
- Follow this repo's existing testing convention: assert-based `scripts/check-*.mts` scripts extending existing files, no test framework. No automated coverage for Supabase persistence calls or UI/sort code — verified manually instead, matching every other feature in this project.
- Verification before each task's commit: `npm run build` and `npx eslint app scripts` must both pass clean (0 errors; pre-existing warnings in files this plan doesn't touch are fine).

Spec: `docs/superpowers/specs/2026-08-19-application-tracker-design.md`

**Note for whoever finishes this branch:** after merging, the SQL in Task 1 Step 1 needs to be run against the production Supabase project's SQL editor **before** this code is deployed — not just "at some point before this feature works." `app/lib/saved-scholarships.ts`'s `loadSavedAwards` now selects `application_status`; if that column doesn't exist yet, Supabase returns an error (`42703`/`PGRST204`) that the existing `if (error || !data) return []` swallows silently, which would make every student's Saved tab render as empty until the migration runs. Apply the migration first, deploy second. (Same manual step required for every previous schema change in this project — not part of any task in this plan, since it needs production database access this plan's implementer won't have.)

---

### Task 1: Data model and persistence

**Files:**
- Modify: `supabase/schema.sql`
- Modify: `app/lib/saved-scholarships.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `export type ApplicationStatus = "not-started" | "in-progress" | "submitted" | "awarded" | "not-awarded"` and `export const APPLICATION_STATUS_OPTIONS: { value: ApplicationStatus; label: string }[]` from `app/lib/saved-scholarships.ts` — both Task 2 and Task 3 import these. `SavedAwardRef` gains a required `status: ApplicationStatus` field. New exported function `setApplicationStatus(userId: string, kind: "static" | "catalogue", id: string, status: ApplicationStatus): Promise<void>`.

- [ ] **Step 1: Add the schema columns**

In `supabase/schema.sql`, find this existing line:

```sql
alter table saved_scholarships add column if not exists reminder_sent_at timestamptz;
```

Add these two lines directly after it:

```sql
alter table saved_scholarships add column if not exists application_status text not null default 'not-started'
  check (application_status in ('not-started','in-progress','submitted','awarded','not-awarded'));
alter table saved_scholarships add column if not exists application_status_updated_at timestamptz;
```

- [ ] **Step 2: Rewrite `app/lib/saved-scholarships.ts`**

Replace the full file with:

```ts
"use client";

import { getSupabaseClient } from "./profile";

export type ApplicationStatus = "not-started" | "in-progress" | "submitted" | "awarded" | "not-awarded";

export const APPLICATION_STATUS_OPTIONS: { value: ApplicationStatus; label: string }[] = [
  { value: "not-started", label: "Not started" },
  { value: "in-progress", label: "In progress" },
  { value: "submitted", label: "Submitted" },
  { value: "awarded", label: "Awarded" },
  { value: "not-awarded", label: "Not awarded" },
];

export type SavedAwardRef = { kind: "static" | "catalogue"; id: string; status: ApplicationStatus };

export async function loadSavedAwards(userId: string): Promise<SavedAwardRef[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase.from("saved_scholarships").select("award_kind, award_id, application_status").eq("user_id", userId);
  if (error || !data) return [];
  return data.map((row) => ({ kind: row.award_kind as SavedAwardRef["kind"], id: row.award_id as string, status: (row.application_status ?? "not-started") as ApplicationStatus }));
}

export async function saveAward(userId: string, kind: SavedAwardRef["kind"], id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("saved_scholarships").upsert({ user_id: userId, award_kind: kind, award_id: id }, { onConflict: "user_id,award_kind,award_id" });
  if (error) throw error;
}

export async function unsaveAward(userId: string, kind: SavedAwardRef["kind"], id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("saved_scholarships").delete().eq("user_id", userId).eq("award_kind", kind).eq("award_id", id);
  if (error) throw error;
}

export async function setApplicationStatus(userId: string, kind: SavedAwardRef["kind"], id: string, status: ApplicationStatus): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("saved_scholarships").update({ application_status: status, application_status_updated_at: new Date().toISOString() }).eq("user_id", userId).eq("award_kind", kind).eq("award_id", id);
  if (error) throw error;
}
```

- [ ] **Step 3: Build and lint**

```bash
npm run build
npx eslint app scripts
```

Expected: both pass clean. (`app/scholarships/page.tsx`'s existing call `loadSavedAwards(userId).then((rows) => setSavedKeys(new Set(rows.map((row) => savedKey(row.kind, row.id)))))` only reads `row.kind`/`row.id`, so adding a new `status` field to what `loadSavedAwards` returns does not break this call site — Task 3 is what actually starts using `row.status`.)

- [ ] **Step 4: Commit**

```bash
git add supabase/schema.sql app/lib/saved-scholarships.ts
git commit -m "Add application status to the saved-scholarships data model"
```

---

### Task 2: Deadline reminder pipeline changes

**Files:**
- Modify: `app/lib/deadline-reminders.ts`
- Modify: `app/lib/reminder-email.ts`
- Modify: `app/api/cron/deadline-reminders/route.ts`
- Modify: `scripts/check-deadline-reminders.mts`
- Modify: `scripts/check-reminder-email.mts`

**Interfaces:**
- Consumes: `ApplicationStatus` type from `app/lib/saved-scholarships.ts` (Task 1).
- Produces: `SavedReminderRow` gains a required `applicationStatus: ApplicationStatus` field; `QualifyingReminder` gains the same. `ReminderEmailInput` gains an optional `applicationStatus?: ApplicationStatus` field.

- [ ] **Step 1: Update `app/lib/deadline-reminders.ts`**

Replace the full file with:

```ts
import type { CatalogueAward } from "./catalogue-matching";
import { extractDeadline, resolveDeadlineDate } from "./deadline";
import type { ApplicationStatus } from "./saved-scholarships";

export type SavedReminderRow = { userId: string; awardId: string; applicationStatus: ApplicationStatus };
export type QualifyingReminder = { userId: string; award: CatalogueAward; deadlineText: string; daysUntil: number; applicationStatus: ApplicationStatus };

const DONE_STATUSES: ApplicationStatus[] = ["submitted", "awarded", "not-awarded"];

export function findQualifyingReminders(
  rows: SavedReminderRow[],
  catalogue: Map<string, CatalogueAward>,
  today: Date = new Date()
): QualifyingReminder[] {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const results: QualifyingReminder[] = [];
  for (const row of rows) {
    if (DONE_STATUSES.includes(row.applicationStatus)) continue;
    const award = catalogue.get(row.awardId);
    if (!award) continue;
    const deadlineText = extractDeadline(award.details);
    if (!deadlineText) continue;
    const deadlineDate = resolveDeadlineDate(deadlineText, today);
    if (!deadlineDate) continue;
    const daysUntil = Math.ceil((deadlineDate.getTime() - startOfToday.getTime()) / 86400000);
    if (daysUntil >= 0 && daysUntil <= 7) {
      results.push({ userId: row.userId, award, deadlineText, daysUntil, applicationStatus: row.applicationStatus });
    }
  }
  return results;
}
```

- [ ] **Step 2: Update `app/lib/reminder-email.ts`**

Replace the full file with:

```ts
import type { CatalogueAward } from "./catalogue-matching";
import type { ApplicationStatus } from "./saved-scholarships";
import { getSiteUrl } from "./site-url";

export type ReminderEmailInput = { award: CatalogueAward; deadlineText: string; daysUntil: number; applicationStatus?: ApplicationStatus };

export function buildReminderEmail(input: ReminderEmailInput): { subject: string; html: string } {
  const { award, deadlineText, daysUntil, applicationStatus } = input;
  const siteUrl = getSiteUrl();
  const closesPhrase = daysUntil === 0 ? "closes today" : `closes in ${daysUntil} ${daysUntil === 1 ? "day" : "days"}`;
  const fromNowPhrase = daysUntil === 0 ? "today" : `${daysUntil} ${daysUntil === 1 ? "day" : "days"} from now`;
  const notStarted = applicationStatus === "not-started";
  const subject = notStarted ? `Not started yet: ${award.title} ${closesPhrase}` : `Reminder: ${award.title} ${closesPhrase}`;
  const openingLine = notStarted
    ? `<p>You haven't started your application for <strong>${award.title}</strong> yet. It has a published deadline of <strong>${deadlineText}</strong> — that's ${fromNowPhrase}.</p>`
    : `<p><strong>${award.title}</strong> has a published deadline of <strong>${deadlineText}</strong> — that's ${fromNowPhrase}.</p>`;
  const html = `
    <p>Hi,</p>
    ${openingLine}
    <p><a href="${award.sourceUrl}">View official page</a></p>
    <p><a href="${siteUrl}/scholarships?view=saved">Open your saved scholarships in QScout</a></p>
    <p>QScout is not affiliated with, endorsed by, or operated by Queen's University. This is guidance, not a final decision — always confirm details on the official page before applying.</p>
    <p>Don't want these emails? Turn them off any time in <a href="${siteUrl}/settings">Settings</a>.</p>
  `.trim();
  return { subject, html };
}

export async function sendReminderEmail(to: string, input: ReminderEmailInput): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromAddress = process.env.REMINDER_EMAIL_FROM;
  if (!apiKey || !fromAddress) return false;
  const { subject, html } = buildReminderEmail(input);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromAddress, to, subject, html }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
```

(Only `ReminderEmailInput` and `buildReminderEmail` change; `sendReminderEmail` is unchanged — reproduced here in full because this is a full-file replacement.)

- [ ] **Step 3: Update `app/api/cron/deadline-reminders/route.ts`**

Add this import alongside the existing ones at the top of the file:

```ts
import type { ApplicationStatus } from "../../../lib/saved-scholarships";
```

Find:

```ts
  const { data: savedRows, error: queryError } = await supabase
    .from("saved_scholarships")
    .select("id, user_id, award_id, profiles!inner(deadline_reminders_enabled)")
    .eq("award_kind", "catalogue")
    .is("reminder_sent_at", null)
    .eq("profiles.deadline_reminders_enabled", true);
```

Replace with:

```ts
  const { data: savedRows, error: queryError } = await supabase
    .from("saved_scholarships")
    .select("id, user_id, award_id, application_status, profiles!inner(deadline_reminders_enabled)")
    .eq("award_kind", "catalogue")
    .is("reminder_sent_at", null)
    .eq("profiles.deadline_reminders_enabled", true);
```

Find:

```ts
  const rows: SavedReminderRow[] = savedRows.map((row) => ({ userId: row.user_id as string, awardId: row.award_id as string }));
```

Replace with:

```ts
  const rows: SavedReminderRow[] = savedRows.map((row) => ({ userId: row.user_id as string, awardId: row.award_id as string, applicationStatus: (row.application_status ?? "not-started") as ApplicationStatus }));
```

Find:

```ts
    const delivered = await sendReminderEmail(email, { award: reminder.award, deadlineText: reminder.deadlineText, daysUntil: reminder.daysUntil });
```

Replace with:

```ts
    const delivered = await sendReminderEmail(email, { award: reminder.award, deadlineText: reminder.deadlineText, daysUntil: reminder.daysUntil, applicationStatus: reminder.applicationStatus });
```

- [ ] **Step 4: Extend `scripts/check-deadline-reminders.mts`**

Replace the full file with:

```ts
// Run with: npx tsx scripts/check-deadline-reminders.mts (plain "node" can't resolve deadline-reminders.ts's extensionless import of ./deadline)
import { findQualifyingReminders, type SavedReminderRow } from "../app/lib/deadline-reminders.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

function makeAward(id: string, details: string): CatalogueAward {
  return { id, section: "Open to All Students", title: `Award ${id}`, details, sourceUrl: "https://example.com", sourceLabel: "Test source", applicationRequired: true };
}

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

// Fixed "today" for deterministic tests: August 14, 2026.
const today = new Date(2026, 7, 14);

// Deadline exactly 7 days out (August 21) qualifies.
const sevenDaysAward = makeAward("seven-days", "Applications are due no later than August 21.");
const sevenDaysRow: SavedReminderRow = { userId: "user-1", awardId: "seven-days", applicationStatus: "not-started" };
check(
  "7 days out qualifies",
  findQualifyingReminders([sevenDaysRow], new Map([["seven-days", sevenDaysAward]]), today).length === 1
);

// Deadline 8 days out (August 22) does not qualify.
const eightDaysAward = makeAward("eight-days", "Applications are due no later than August 22.");
const eightDaysRow: SavedReminderRow = { userId: "user-1", awardId: "eight-days", applicationStatus: "not-started" };
check(
  "8 days out does not qualify",
  findQualifyingReminders([eightDaysRow], new Map([["eight-days", eightDaysAward]]), today).length === 0
);

// Deadline today (August 14) qualifies.
const todayAward = makeAward("today-deadline", "Applications are due no later than August 14.");
const todayRow: SavedReminderRow = { userId: "user-1", awardId: "today-deadline", applicationStatus: "not-started" };
check(
  "deadline today qualifies",
  findQualifyingReminders([todayRow], new Map([["today-deadline", todayAward]]), today).length === 1
);

// An award whose id isn't in the catalogue map is excluded.
const missingRow: SavedReminderRow = { userId: "user-1", awardId: "not-in-catalogue", applicationStatus: "not-started" };
check(
  "award missing from catalogue is excluded",
  findQualifyingReminders([missingRow], new Map([["seven-days", sevenDaysAward]]), today).length === 0
);

// An award with no extractable deadline is excluded.
const noDeadlineAward = makeAward("no-deadline", "Please visit the official website for more information.");
const noDeadlineRow: SavedReminderRow = { userId: "user-1", awardId: "no-deadline", applicationStatus: "not-started" };
check(
  "award with no extractable deadline is excluded",
  findQualifyingReminders([noDeadlineRow], new Map([["no-deadline", noDeadlineAward]]), today).length === 0
);

// A deadline already passed this cycle rolls to next year (resolveDeadlineDate's job), so it's far more than 7 days out today.
const pastAward = makeAward("past-deadline", "Applications are due no later than August 1.");
const pastRow: SavedReminderRow = { userId: "user-1", awardId: "past-deadline", applicationStatus: "not-started" };
check(
  "already-passed deadline (rolled to next year) does not qualify",
  findQualifyingReminders([pastRow], new Map([["past-deadline", pastAward]]), today).length === 0
);

// Multiple rows: only the qualifying ones are returned, each with the correct daysUntil.
const mixedRows: SavedReminderRow[] = [sevenDaysRow, eightDaysRow, todayRow];
const mixedCatalogue = new Map([
  ["seven-days", sevenDaysAward],
  ["eight-days", eightDaysAward],
  ["today-deadline", todayAward],
]);
const mixedResults = findQualifyingReminders(mixedRows, mixedCatalogue, today);
check("multiple rows: exactly the 2 qualifying ones are returned", mixedResults.length === 2);
check(
  "multiple rows: daysUntil is correct for the 7-day one",
  mixedResults.find((r) => r.award.id === "seven-days")?.daysUntil === 7
);
check(
  "multiple rows: daysUntil is correct for the today one",
  mixedResults.find((r) => r.award.id === "today-deadline")?.daysUntil === 0
);

// A "submitted" row is excluded even though its deadline would otherwise qualify.
const submittedRow: SavedReminderRow = { userId: "user-1", awardId: "seven-days", applicationStatus: "submitted" };
check(
  "a submitted award is excluded even with a qualifying deadline",
  findQualifyingReminders([submittedRow], new Map([["seven-days", sevenDaysAward]]), today).length === 0
);

// An "awarded" row is excluded.
const awardedRow: SavedReminderRow = { userId: "user-1", awardId: "seven-days", applicationStatus: "awarded" };
check(
  "an awarded award is excluded even with a qualifying deadline",
  findQualifyingReminders([awardedRow], new Map([["seven-days", sevenDaysAward]]), today).length === 0
);

// A "not-awarded" row is excluded.
const notAwardedRow: SavedReminderRow = { userId: "user-1", awardId: "seven-days", applicationStatus: "not-awarded" };
check(
  "a not-awarded award is excluded even with a qualifying deadline",
  findQualifyingReminders([notAwardedRow], new Map([["seven-days", sevenDaysAward]]), today).length === 0
);

// An "in-progress" row still qualifies — only submitted/awarded/not-awarded are excluded.
const inProgressRow: SavedReminderRow = { userId: "user-1", awardId: "seven-days", applicationStatus: "in-progress" };
check(
  "an in-progress award still qualifies",
  findQualifyingReminders([inProgressRow], new Map([["seven-days", sevenDaysAward]]), today).length === 1
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 5: Extend `scripts/check-reminder-email.mts`**

Replace the full file with:

```ts
// Run with: npx tsx scripts/check-reminder-email.mts (plain "node" can't resolve reminder-email.ts's extensionless import of ./site-url)
import { buildReminderEmail, type ReminderEmailInput } from "../app/lib/reminder-email.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

function makeAward(overrides: Partial<CatalogueAward> = {}): CatalogueAward {
  return {
    id: "test-award",
    section: "Open to All Students",
    title: "Test Memorial Scholarship",
    details: "Applications are due no later than 31st March.",
    sourceUrl: "https://www.queensu.ca/registrar/financial-aid/example",
    sourceLabel: "Test source",
    applicationRequired: true,
    ...overrides,
  };
}

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const sevenDaysInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 7 };
const sevenDaysResult = buildReminderEmail(sevenDaysInput);
check("subject includes the award title", sevenDaysResult.subject.includes("Test Memorial Scholarship"));
check("subject uses plural 'days' for daysUntil=7", sevenDaysResult.subject.includes("7 days"));
check("body quotes the deadline text exactly as published (not reformatted)", sevenDaysResult.html.includes("31st March"));
check("body links to the award's official source URL", sevenDaysResult.html.includes("https://www.queensu.ca/registrar/financial-aid/example"));
check("subject is not escalated when no applicationStatus is passed", sevenDaysResult.subject.startsWith("Reminder:"));

const oneDayInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 1 };
const oneDayResult = buildReminderEmail(oneDayInput);
check("subject uses singular 'day' for daysUntil=1", oneDayResult.subject.includes("1 day") && !oneDayResult.subject.includes("1 days"));

const todayInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 0 };
const todayResult = buildReminderEmail(todayInput);
check("subject says 'closes today' for daysUntil=0", todayResult.subject.includes("closes today"));
check("body says 'today' not '0 days' for daysUntil=0", todayResult.html.includes("that's today") && !todayResult.html.includes("0 days"));

const notStartedInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 7, applicationStatus: "not-started" };
const notStartedResult = buildReminderEmail(notStartedInput);
check("not-started subject is escalated", notStartedResult.subject.startsWith("Not started yet:"));
check("not-started body says the student hasn't started", notStartedResult.html.includes("haven't started your application"));
check("not-started body still quotes the exact published deadline text", notStartedResult.html.includes("31st March"));

const inProgressInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 7, applicationStatus: "in-progress" };
const inProgressResult = buildReminderEmail(inProgressInput);
check("in-progress subject is NOT escalated", inProgressResult.subject.startsWith("Reminder:"));
check("in-progress body does NOT say the student hasn't started", !inProgressResult.html.includes("haven't started your application"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 6: Run the check scripts**

```bash
npx tsx scripts/check-deadline-reminders.mts
npx tsx scripts/check-reminder-email.mts
```

Expected: every `check(...)` line prints `PASS:`, both ending in `All checks passed.` with exit code 0.

- [ ] **Step 7: Build and lint**

```bash
npm run build
npx eslint app scripts
```

Expected: both pass clean.

- [ ] **Step 8: Commit**

```bash
git add app/lib/deadline-reminders.ts app/lib/reminder-email.ts app/api/cron/deadline-reminders/route.ts scripts/check-deadline-reminders.mts scripts/check-reminder-email.mts
git commit -m "Stop reminding about decided applications and escalate copy for not-started ones"
```

---

### Task 3: Saved-tab status control, sort order, and styling

**Files:**
- Modify: `app/scholarships/page.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Consumes: `ApplicationStatus`, `APPLICATION_STATUS_OPTIONS`, `setApplicationStatus` from `app/lib/saved-scholarships.ts` (Task 1).
- Produces: nothing new — this is the leaf UI consumer, the final piece of this feature.

- [ ] **Step 1: Import the new symbols**

In `app/scholarships/page.tsx`, find:

```ts
import { loadSavedAwards, saveAward, unsaveAward } from "../lib/saved-scholarships";
```

Replace with:

```ts
import { loadSavedAwards, saveAward, unsaveAward, setApplicationStatus, APPLICATION_STATUS_OPTIONS, type ApplicationStatus } from "../lib/saved-scholarships";
```

- [ ] **Step 2: Add status props to `ScholarshipCard`**

Find:

```ts
function ScholarshipCard({ scholarship, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint, isGlowing }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean }) {
```

Replace with:

```ts
function ScholarshipCard({ scholarship, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint, isGlowing, applicationStatus, onStatusChange }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean; applicationStatus?: ApplicationStatus; onStatusChange?: (status: ApplicationStatus) => void }) {
```

Find:

```tsx
    <div className="scholarship-match-meta"><span><b>Value:</b> {scholarship.value}</span><span><b>Application:</b> {scholarship.application}</span></div>
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}</p>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
```

Replace with:

```tsx
    <div className="scholarship-match-meta"><span><b>Value:</b> {scholarship.value}</span><span><b>Application:</b> {scholarship.application}</span></div>
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}</p>}
    {applicationStatus && onStatusChange && <label className={`scholarship-application-status ${applicationStatus}`}>Application status<select value={applicationStatus} onChange={(event) => onStatusChange(event.target.value as ApplicationStatus)}>{APPLICATION_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
```

- [ ] **Step 3: Add status props to `CatalogueCard`**

Find:

```ts
function CatalogueCard({ award, context, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint, isGlowing }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean }) {
```

Replace with:

```ts
function CatalogueCard({ award, context, answers, onAnswer, saved, onToggleSave, deadlineText, actionHint, isGlowing, applicationStatus, onStatusChange }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; onAnswer: (questionId: string, value: string) => void; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean; applicationStatus?: ApplicationStatus; onStatusChange?: (status: ApplicationStatus) => void }) {
```

Find:

```tsx
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}</p>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
```

Replace with:

```tsx
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}</p>}
    {applicationStatus && onStatusChange && <label className={`scholarship-application-status ${applicationStatus}`}>Application status<select value={applicationStatus} onChange={(event) => onStatusChange(event.target.value as ApplicationStatus)}>{APPLICATION_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
```

(Note: Step 2's find block includes the preceding `scholarship-match-meta` line, which only exists in `ScholarshipCard` — so Step 2's edit is unambiguous on its own. Step 3's find block, above, is shorter and would otherwise also match inside `ScholarshipCard`, but by the time Step 3 runs, Step 2 has already inserted the status-control line between `deadlineText` and `scholarship-match-reason` there, breaking that adjacency — so Step 3's find only matches inside `CatalogueCard` at that point. Apply the steps in order as written and each edit will find exactly one match.)

- [ ] **Step 4: Add the `applicationStatuses` state**

Find:

```ts
  const [highlightTarget, setHighlightTarget] = useState<{ id: string; kind: "static" | "catalogue" } | null>(null);
  const [glowingId, setGlowingId] = useState<string | null>(null);
```

Add directly after it:

```ts
  const [applicationStatuses, setApplicationStatuses] = useState<Map<string, ApplicationStatus>>(new Map());
```

- [ ] **Step 5: Populate it when saved awards load**

Find:

```ts
  useEffect(() => {
    if (!userId) { setSavedKeys(new Set()); return; }
    loadSavedAwards(userId).then((rows) => setSavedKeys(new Set(rows.map((row) => savedKey(row.kind, row.id)))));
  }, [userId]);
```

Replace with:

```ts
  useEffect(() => {
    if (!userId) { setSavedKeys(new Set()); setApplicationStatuses(new Map()); return; }
    loadSavedAwards(userId).then((rows) => {
      setSavedKeys(new Set(rows.map((row) => savedKey(row.kind, row.id))));
      setApplicationStatuses(new Map(rows.map((row) => [savedKey(row.kind, row.id), row.status])));
    });
  }, [userId]);
```

- [ ] **Step 6: Keep `applicationStatuses` in sync with save/unsave**

Find:

```ts
  const toggleSave = (kind: "static" | "catalogue", id: string) => {
    const key = savedKey(kind, id);
    if (!userId) { setActionHint({ key, type: "signin" }); return; }
    setActionHint(null);
    const wasSaved = savedKeys.has(key);
    setSavedKeys((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(key); else next.add(key);
      return next;
    });
    const action = wasSaved ? unsaveAward(userId, kind, id) : saveAward(userId, kind, id);
    action.catch(() => {
      setSavedKeys((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(key); else next.delete(key);
        return next;
      });
      setActionHint({ key, type: "error" });
    });
  };
```

Replace with:

```ts
  const toggleSave = (kind: "static" | "catalogue", id: string) => {
    const key = savedKey(kind, id);
    if (!userId) { setActionHint({ key, type: "signin" }); return; }
    setActionHint(null);
    const wasSaved = savedKeys.has(key);
    const previousStatus = applicationStatuses.get(key);
    setSavedKeys((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(key); else next.add(key);
      return next;
    });
    setApplicationStatuses((current) => {
      const next = new Map(current);
      if (wasSaved) next.delete(key); else next.set(key, "not-started");
      return next;
    });
    const action = wasSaved ? unsaveAward(userId, kind, id) : saveAward(userId, kind, id);
    action.catch(() => {
      setSavedKeys((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(key); else next.delete(key);
        return next;
      });
      setApplicationStatuses((current) => {
        const next = new Map(current);
        if (wasSaved && previousStatus) next.set(key, previousStatus);
        else if (!wasSaved) next.delete(key);
        return next;
      });
      setActionHint({ key, type: "error" });
    });
  };
```

(The `previousStatus` capture matters for the rollback path: if unsaving fails, the card needs to go back to whatever status it actually had, not silently reset to "Not started".)

- [ ] **Step 7: Add the status-change handler**

Directly after the `toggleSave` function (before the `return <main ...` line), add:

```ts
  const changeApplicationStatus = (kind: "static" | "catalogue", id: string, status: ApplicationStatus) => {
    if (!userId) return;
    const key = savedKey(kind, id);
    const previousStatus = applicationStatuses.get(key);
    setApplicationStatuses((current) => new Map(current).set(key, status));
    setApplicationStatus(userId, kind, id, status).catch(() => {
      setApplicationStatuses((current) => {
        const next = new Map(current);
        if (previousStatus) next.set(key, previousStatus);
        return next;
      });
      setActionHint({ key, type: "error" });
    });
  };
```

- [ ] **Step 8: Use application status to sort the Saved tab**

Find:

```ts
  const itemDeadlineText = (item: ScholarshipListItem) => extractDeadline(item.kind === "static" ? `${item.scholarship.application} ${item.scholarship.requirements.join(" ")}` : item.award.details);
  const orderedCards: ScholarshipListItem[] = [
    ...visibleScholarships.map((scholarship) => ({ kind: "static" as const, scholarship })),
    ...visibleCatalogue.map((award) => ({ kind: "catalogue" as const, award })),
  ].sort((left, right) => {
    const leftStatus = left.kind === "static" ? evaluations[left.scholarship.id].status : catalogueEvaluation(left.award, context, catalogueAnswers[left.award.id] ?? {}).status;
    const rightStatus = right.kind === "static" ? evaluations[right.scholarship.id].status : catalogueEvaluation(right.award, context, catalogueAnswers[right.award.id] ?? {}).status;
    const priority = (status: EvaluationStatus) => status === "match" ? 0 : status === "review" ? 1 : 2;
    if (view === "saved") {
      const statusDiff = priority(leftStatus) - priority(rightStatus);
      return statusDiff !== 0 ? statusDiff : deadlineSortKey(itemDeadlineText(left)) - deadlineSortKey(itemDeadlineText(right));
    }
    return priority(leftStatus) - priority(rightStatus);
  });
```

Replace with:

```ts
  const itemDeadlineText = (item: ScholarshipListItem) => extractDeadline(item.kind === "static" ? `${item.scholarship.application} ${item.scholarship.requirements.join(" ")}` : item.award.details);
  const itemKey = (item: ScholarshipListItem) => item.kind === "static" ? savedKey("static", item.scholarship.id) : savedKey("catalogue", item.award.id);
  const applicationStatusPriority = (status: ApplicationStatus) => status === "not-started" || status === "in-progress" ? 0 : status === "submitted" ? 1 : 2;
  const orderedCards: ScholarshipListItem[] = [
    ...visibleScholarships.map((scholarship) => ({ kind: "static" as const, scholarship })),
    ...visibleCatalogue.map((award) => ({ kind: "catalogue" as const, award })),
  ].sort((left, right) => {
    const leftStatus = left.kind === "static" ? evaluations[left.scholarship.id].status : catalogueEvaluation(left.award, context, catalogueAnswers[left.award.id] ?? {}).status;
    const rightStatus = right.kind === "static" ? evaluations[right.scholarship.id].status : catalogueEvaluation(right.award, context, catalogueAnswers[right.award.id] ?? {}).status;
    const priority = (status: EvaluationStatus) => status === "match" ? 0 : status === "review" ? 1 : 2;
    if (view === "saved") {
      const leftAppStatus = applicationStatuses.get(itemKey(left)) ?? "not-started";
      const rightAppStatus = applicationStatuses.get(itemKey(right)) ?? "not-started";
      const statusDiff = applicationStatusPriority(leftAppStatus) - applicationStatusPriority(rightAppStatus);
      return statusDiff !== 0 ? statusDiff : deadlineSortKey(itemDeadlineText(left)) - deadlineSortKey(itemDeadlineText(right));
    }
    return priority(leftStatus) - priority(rightStatus);
  });
```

(This replaces eligibility-match-status as the Saved tab's primary sort key with application-status priority — every other tab's sort is untouched, since this whole block only changes behavior inside the `if (view === "saved")` branch.)

- [ ] **Step 9: Pass the new props at the card call sites**

Find:

```tsx
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item) => {
        const deadlineText = view === "saved" ? itemDeadlineText(item) : undefined;
        return item.kind === "static"
          ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} onAnswer={(questionId, value) => answer(item.scholarship.id, questionId, value)} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-static-${item.scholarship.id}`} />
          : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} onAnswer={(questionId, value) => answerCatalogue(item.award.id, questionId, value)} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-catalogue-${item.award.id}`} />;
      })}</div>
```

Replace with:

```tsx
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item) => {
        const deadlineText = view === "saved" ? itemDeadlineText(item) : undefined;
        return item.kind === "static"
          ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} onAnswer={(questionId, value) => answer(item.scholarship.id, questionId, value)} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-static-${item.scholarship.id}`} applicationStatus={view === "saved" ? applicationStatuses.get(savedKey("static", item.scholarship.id)) ?? "not-started" : undefined} onStatusChange={view === "saved" ? (status) => changeApplicationStatus("static", item.scholarship.id, status) : undefined} />
          : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} onAnswer={(questionId, value) => answerCatalogue(item.award.id, questionId, value)} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-catalogue-${item.award.id}`} applicationStatus={view === "saved" ? applicationStatuses.get(savedKey("catalogue", item.award.id)) ?? "not-started" : undefined} onStatusChange={view === "saved" ? (status) => changeApplicationStatus("catalogue", item.award.id, status) : undefined} />;
      })}</div>
```

- [ ] **Step 10: Add the status control CSS**

Append to `app/globals.css`:

```css
.scholarship-application-status{color:var(--qc-89);display:grid;font-size:10px;font-weight:700;gap:5px;margin-top:10px;text-transform:uppercase;letter-spacing:.05em}
.scholarship-application-status select{background:var(--qc-110);border:1px solid transparent;border-radius:8px;color:var(--qc-98);font:600 12px 'DM Sans';height:36px;padding:0 9px;text-transform:none;letter-spacing:normal}
.scholarship-application-status.awarded select{background:var(--qc-130);color:var(--qc-131)}
.scholarship-application-status.not-awarded select{background:var(--qc-53);color:var(--qc-90)}
.scholarship-application-status select:focus{outline:2px solid var(--qc-116)}
```

- [ ] **Step 11: Build and lint**

```bash
npm run build
npx eslint app scripts
```

Expected: both pass clean.

- [ ] **Step 12: Manual verification**

Requires the Task 1 schema migration to have been applied to whichever Supabase project `npm run dev` points at (see the plan header's note).

```bash
npm run dev
```

1. Sign in, save a scholarship, open the Saved tab, confirm it shows "Not started" in the new status dropdown by default.
2. Change its status through each of the 5 options, refresh the page, confirm the change persisted.
3. Save a second scholarship with a different deadline than the first, set the first one to "Submitted," confirm the Saved tab now shows the still-active (non-submitted) one first regardless of which has the sooner deadline.
4. Confirm the status control does NOT appear on the same award's card when viewed from "All routes" or "Strong matches" — it should only ever show on the Saved tab.
5. (Depends on Task 2 also being merged.) Set a catalogue-sourced saved award's status to "Submitted," manually trigger `GET /api/cron/deadline-reminders` with the correct `CRON_SECRET` bearer header, and confirm no reminder email is sent for it even if its deadline is within the usual 7-day window. Then set a different catalogue-sourced saved award to "Not started" with a deadline inside that window, trigger the cron again, and confirm the resulting email (check the Resend dashboard or logs) uses the escalated "Not started yet" subject line.

- [ ] **Step 13: Commit**

```bash
git add app/scholarships/page.tsx app/globals.css
git commit -m "Add application status tracking to the Saved tab"
```
