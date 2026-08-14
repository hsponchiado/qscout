# Deadline Reminder Emails Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Email a student once, about 7 days before a saved scholarship's deadline, using a daily Vercel Cron job — reusing the existing `/api/scholarships` catalogue and the `extractDeadline`/`resolveDeadlineDate` helpers already in `app/lib/deadline.ts`.

**Architecture:** A pure decision function (`findQualifyingReminders`) decides which saved awards are due for a reminder, given already-filtered rows and the live catalogue as a `Map`. A thin cron route (`app/api/cron/deadline-reminders/route.ts`) does all the I/O around it: auth, a service-role Supabase query, fetching the catalogue, calling the decision function, sending via Resend, and marking rows as sent. A separate module builds and sends the actual email. A Settings toggle controls the one account-wide opt-out.

**Tech Stack:** Next.js 15 App Router (Route Handlers), Supabase (service-role client, new), Vercel Cron (`vercel.json`), Resend's HTTP API via plain `fetch` (no new npm dependency). Self-checks follow the existing `.mts` project convention (see `scripts/check-catalogue-question-relevance.mts`, `scripts/check-deadline-extraction.mts`).

## Global Constraints

- Reminders only ever apply to `saved_scholarships` rows with `award_kind = 'catalogue'`. Static awards (`app/lib/scholarships-data.ts`) have no deadline field and no description text to extract one from — spec, "Out of scope".
- `reminder_sent_at` is set once and never cleared: one reminder ever per saved award for v1 — spec, "Out of scope" / "Schema changes".
- The reminder window is `0 <= daysUntil <= 7`, not `daysUntil === 7` — this is deliberately self-healing against a missed cron run or a late save, not a stricter exact-day check — spec, "Cron endpoint".
- No new npm dependency for sending email. A plain `fetch()` POST to `https://api.resend.com/emails`, not the `resend` SDK — spec, "Cron endpoint".
- No unsubscribe-token/mailing-list mechanism. The email points to `/settings`, where the one account-wide toggle lives — spec, "Email content".
- No UI change beyond the one Settings toggle — no "days left" badge, no notification center — spec, "Out of scope".
- Per-row errors during the cron run are non-fatal (log and continue); a failed `/api/scholarships` fetch aborts the whole run early without marking anything as sent — spec, "Error handling".
- Production sending requires a domain verified with Resend, which does not exist yet. This plan produces working code against that eventual domain; verifying a domain is an external prerequisite this plan does not complete — spec, "Out of scope".

---

### Task 1: Add reminder schema columns

**Files:**
- Modify: `supabase/schema.sql`

**Interfaces:**
- Consumes: nothing.
- Produces: two columns later tasks depend on — `saved_scholarships.reminder_sent_at` (timestamptz, nullable, default null) and `profiles.deadline_reminders_enabled` (boolean, not null, default true).

- [ ] **Step 1: Add the `profiles` column**

In `supabase/schema.sql`, find this line (the last of the `profiles` scholarship-column additions, directly before `create table opportunities`):

```sql
alter table profiles add column if not exists application_effort text;
```

Add a new line directly after it:

```sql
alter table profiles add column if not exists application_effort text;
alter table profiles add column if not exists deadline_reminders_enabled boolean not null default true;
```

- [ ] **Step 2: Add the `saved_scholarships` column**

Find this block near the end of the file:

```sql
create table saved_scholarships (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references profiles(id) on delete cascade,
  award_kind text not null check (award_kind in ('static','catalogue')),
  award_id text not null,
  created_at timestamptz default now(),
  unique(user_id, award_kind, award_id)
);
alter table saved_scholarships enable row level security;
create policy "users manage own saved scholarships" on saved_scholarships for all using (auth.uid() = user_id);
```

Add a new line directly after the policy line:

```sql
create table saved_scholarships (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references profiles(id) on delete cascade,
  award_kind text not null check (award_kind in ('static','catalogue')),
  award_id text not null,
  created_at timestamptz default now(),
  unique(user_id, award_kind, award_id)
);
alter table saved_scholarships enable row level security;
create policy "users manage own saved scholarships" on saved_scholarships for all using (auth.uid() = user_id);
alter table saved_scholarships add column if not exists reminder_sent_at timestamptz;
```

- [ ] **Step 3: Apply the migration to the Supabase project**

There is no local Supabase instance in this repo to run this against automatically. Open the Supabase project's SQL editor and run just the two new lines:

```sql
alter table profiles add column if not exists deadline_reminders_enabled boolean not null default true;
alter table saved_scholarships add column if not exists reminder_sent_at timestamptz;
```

Expected: both statements succeed (they're idempotent — safe to re-run). Confirm in the Supabase table editor that `profiles` now has a `deadline_reminders_enabled` column (boolean, default `true`) and `saved_scholarships` has a `reminder_sent_at` column (timestamptz, nullable).

- [ ] **Step 4: Commit**

```bash
git add supabase/schema.sql
git commit -m "Add reminder_sent_at and deadline_reminders_enabled columns"
```

---

### Task 2: Pure reminder-eligibility decision function

**Files:**
- Create: `app/lib/deadline-reminders.ts`
- Create: `scripts/check-deadline-reminders.mts`

**Interfaces:**
- Consumes: `CatalogueAward` type from `app/lib/catalogue-matching.ts` (fields used: `id`, `details`, plus the rest passed through unchanged); `extractDeadline(text: string): string | null` and `resolveDeadlineDate(deadlineText: string, from?: Date): Date | null` from `app/lib/deadline.ts`.
- Produces:
  - `SavedReminderRow = { userId: string; awardId: string }`
  - `QualifyingReminder = { userId: string; award: CatalogueAward; deadlineText: string; daysUntil: number }`
  - `findQualifyingReminders(rows: SavedReminderRow[], catalogue: Map<string, CatalogueAward>, today?: Date): QualifyingReminder[]` — Task 6's cron route calls this directly.

- [ ] **Step 1: Write the self-check script against the not-yet-existing function**

Create `scripts/check-deadline-reminders.mts`:

```ts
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
const sevenDaysRow: SavedReminderRow = { userId: "user-1", awardId: "seven-days" };
check(
  "7 days out qualifies",
  findQualifyingReminders([sevenDaysRow], new Map([["seven-days", sevenDaysAward]]), today).length === 1
);

// Deadline 8 days out (August 22) does not qualify.
const eightDaysAward = makeAward("eight-days", "Applications are due no later than August 22.");
const eightDaysRow: SavedReminderRow = { userId: "user-1", awardId: "eight-days" };
check(
  "8 days out does not qualify",
  findQualifyingReminders([eightDaysRow], new Map([["eight-days", eightDaysAward]]), today).length === 0
);

// Deadline today (August 14) qualifies.
const todayAward = makeAward("today-deadline", "Applications are due no later than August 14.");
const todayRow: SavedReminderRow = { userId: "user-1", awardId: "today-deadline" };
check(
  "deadline today qualifies",
  findQualifyingReminders([todayRow], new Map([["today-deadline", todayAward]]), today).length === 1
);

// An award whose id isn't in the catalogue map is excluded.
const missingRow: SavedReminderRow = { userId: "user-1", awardId: "not-in-catalogue" };
check(
  "award missing from catalogue is excluded",
  findQualifyingReminders([missingRow], new Map([["seven-days", sevenDaysAward]]), today).length === 0
);

// An award with no extractable deadline is excluded.
const noDeadlineAward = makeAward("no-deadline", "Please visit the official website for more information.");
const noDeadlineRow: SavedReminderRow = { userId: "user-1", awardId: "no-deadline" };
check(
  "award with no extractable deadline is excluded",
  findQualifyingReminders([noDeadlineRow], new Map([["no-deadline", noDeadlineAward]]), today).length === 0
);

// A deadline already passed this cycle rolls to next year (resolveDeadlineDate's job), so it's far more than 7 days out today.
const pastAward = makeAward("past-deadline", "Applications are due no later than August 1.");
const pastRow: SavedReminderRow = { userId: "user-1", awardId: "past-deadline" };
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

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 2: Run the self-check to confirm it fails**

Run: `node scripts/check-deadline-reminders.mts`

Expected: FAIL — a module-load error, since `app/lib/deadline-reminders.ts` doesn't exist yet.

- [ ] **Step 3: Create `app/lib/deadline-reminders.ts`**

```ts
import type { CatalogueAward } from "./catalogue-matching";
import { extractDeadline, resolveDeadlineDate } from "./deadline";

export type SavedReminderRow = { userId: string; awardId: string };
export type QualifyingReminder = { userId: string; award: CatalogueAward; deadlineText: string; daysUntil: number };

export function findQualifyingReminders(
  rows: SavedReminderRow[],
  catalogue: Map<string, CatalogueAward>,
  today: Date = new Date()
): QualifyingReminder[] {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const results: QualifyingReminder[] = [];
  for (const row of rows) {
    const award = catalogue.get(row.awardId);
    if (!award) continue;
    const deadlineText = extractDeadline(award.details);
    if (!deadlineText) continue;
    const deadlineDate = resolveDeadlineDate(deadlineText, today);
    if (!deadlineDate) continue;
    const daysUntil = Math.ceil((deadlineDate.getTime() - startOfToday.getTime()) / 86400000);
    if (daysUntil >= 0 && daysUntil <= 7) {
      results.push({ userId: row.userId, award, deadlineText, daysUntil });
    }
  }
  return results;
}
```

- [ ] **Step 4: Run the self-check to confirm it passes**

Run: `node scripts/check-deadline-reminders.mts`

Expected: every `PASS:` line printed, ending with `All checks passed.` and exit code 0.

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`.

- [ ] **Step 6: Commit**

```bash
git add app/lib/deadline-reminders.ts scripts/check-deadline-reminders.mts
git commit -m "Add findQualifyingReminders decision function"
```

---

### Task 3: Server-only Supabase admin client

**Files:**
- Create: `app/lib/supabase-admin.ts`

**Interfaces:**
- Consumes: `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_URL` env vars (the latter already used by `app/lib/profile.ts`'s `getSupabaseClient`).
- Produces: `getSupabaseAdminClient(): SupabaseClient | null` — Task 6's cron route is the only consumer.

- [ ] **Step 1: Create `app/lib/supabase-admin.ts`**

```ts
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Server-only: uses the service-role key, which bypasses Row Level Security.
// Never import this file from a "use client" component or any code that
// could end up in a browser bundle.
let client: SupabaseClient | null | undefined;

export function getSupabaseAdminClient() {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  client = url && serviceRoleKey
    ? createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
    : null;
  return client;
}
```

This mirrors the existing lazy-singleton pattern in `app/lib/profile.ts`'s `getSupabaseClient()` (same `let client: ... | undefined` guard, same "unconfigured env → null, not a throw" behavior), swapping the anon key for the service-role key and disabling the client-side auth session features that don't apply to a server-only, single-request-lifetime client.

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`.

- [ ] **Step 3: Verify graceful degradation without credentials**

Run:
```bash
node -e '
import("./app/lib/supabase-admin.ts").then(({ getSupabaseAdminClient }) => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const client = getSupabaseAdminClient();
  console.log(client === null ? "PASS: returns null when unconfigured" : "FAIL: expected null");
  process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
  process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
});
'
```
Expected: `PASS: returns null when unconfigured`.

- [ ] **Step 4: Commit**

```bash
git add app/lib/supabase-admin.ts
git commit -m "Add server-only Supabase service-role client helper"
```

---

### Task 4: Reminder email content and Resend send

**Files:**
- Create: `app/lib/reminder-email.ts`
- Create: `scripts/check-reminder-email.mts`

**Interfaces:**
- Consumes: `CatalogueAward` type from `app/lib/catalogue-matching.ts`; `RESEND_API_KEY`, `REMINDER_EMAIL_FROM`, `SITE_URL` env vars (all new).
- Produces:
  - `ReminderEmailInput = { award: CatalogueAward; deadlineText: string; daysUntil: number }`
  - `buildReminderEmail(input: ReminderEmailInput): { subject: string; html: string }` — pure, self-checked.
  - `sendReminderEmail(to: string, input: ReminderEmailInput): Promise<boolean>` — Task 6's cron route is the only consumer.

- [ ] **Step 1: Write the self-check script against the not-yet-existing function**

Create `scripts/check-reminder-email.mts`:

```ts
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

const oneDayInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 1 };
const oneDayResult = buildReminderEmail(oneDayInput);
check("subject uses singular 'day' for daysUntil=1", oneDayResult.subject.includes("1 day") && !oneDayResult.subject.includes("1 days"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 2: Run the self-check to confirm it fails**

Run: `node scripts/check-reminder-email.mts`

Expected: FAIL — a module-load error, since `app/lib/reminder-email.ts` doesn't exist yet.

- [ ] **Step 3: Create `app/lib/reminder-email.ts`**

```ts
import type { CatalogueAward } from "./catalogue-matching";

export type ReminderEmailInput = { award: CatalogueAward; deadlineText: string; daysUntil: number };

export function buildReminderEmail(input: ReminderEmailInput): { subject: string; html: string } {
  const { award, deadlineText, daysUntil } = input;
  const dayWord = daysUntil === 1 ? "day" : "days";
  const siteUrl = process.env.SITE_URL ?? "http://localhost:3000";
  const subject = `Reminder: ${award.title} closes in ${daysUntil} ${dayWord}`;
  const html = `
    <p>Hi,</p>
    <p><strong>${award.title}</strong> has a published deadline of <strong>${deadlineText}</strong> — that's ${daysUntil} ${dayWord} from now.</p>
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
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromAddress, to, subject, html }),
  });
  return response.ok;
}
```

- [ ] **Step 4: Run the self-check to confirm it passes**

Run: `node scripts/check-reminder-email.mts`

Expected: every `PASS:` line printed, ending with `All checks passed.` and exit code 0.

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`.

- [ ] **Step 6: Commit**

```bash
git add app/lib/reminder-email.ts scripts/check-reminder-email.mts
git commit -m "Add reminder email content builder and Resend sender"
```

---

### Task 5: Settings toggle for deadline reminders

**Files:**
- Modify: `app/lib/profile.ts`
- Modify: `app/settings/page.tsx`

**Interfaces:**
- Consumes: the `deadline_reminders_enabled` column from Task 1.
- Produces: `StudentProfile.deadlineRemindersEnabled?: boolean` — no other file in this plan reads it (the cron route in Task 6 reads the column directly via Supabase, not through this client-side type).

- [ ] **Step 1: Add the field to `StudentProfile`**

In `app/lib/profile.ts`, the `StudentProfile` type currently ends with:

```ts
  fundingAmount?: string;
  applicationEffort?: string;
};
```

Change it to:

```ts
  fundingAmount?: string;
  applicationEffort?: string;
  deadlineRemindersEnabled?: boolean;
};
```

- [ ] **Step 2: Map it in `loadProfile`**

In `app/lib/profile.ts`, `loadProfile` currently ends its returned object with:

```ts
    fundingAmount: data.funding_amount ?? undefined,
    applicationEffort: data.application_effort ?? undefined,
  };
```

Change it to:

```ts
    fundingAmount: data.funding_amount ?? undefined,
    applicationEffort: data.application_effort ?? undefined,
    deadlineRemindersEnabled: data.deadline_reminders_enabled ?? true,
  };
```

- [ ] **Step 3: Map it in `saveProfile`**

In `app/lib/profile.ts`, `saveProfile`'s `values` object uses snake_case keys (it's the direct Supabase payload) and currently ends with:

```ts
    funding_amount: profile.fundingAmount ?? null,
    application_effort: profile.applicationEffort ?? null,
  };
```

Change it to:

```ts
    funding_amount: profile.fundingAmount ?? null,
    application_effort: profile.applicationEffort ?? null,
    deadline_reminders_enabled: profile.deadlineRemindersEnabled ?? true,
  };
```

Do **not** add this field to the `legacy` fallback object further down in `saveProfile` — that fallback exists only for pre-migration databases missing the newer optional columns, and every other field added alongside `deadline_reminders_enabled` (e.g. `study_stage`, `funding_amount`) is likewise absent from it. Adding it there would defeat the fallback's purpose.

- [ ] **Step 4: Add the toggle to the Settings page**

In `app/settings/page.tsx`, the "YOUR FUNDING SEARCH" section currently ends and is immediately followed by the "ACCOUNT" section:

```tsx
      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">YOUR FUNDING SEARCH</p><h2>Scholarship routes</h2><p>Choose the kinds of funding and application effort you want QScout to compare.</p></div></div><div className="settings-chips">{scholarshipTypes.map((type) => <button type="button" className={profile.opportunityTypes.includes(type) ? "selected" : ""} onClick={() => update("opportunityTypes", toggle(profile.opportunityTypes, type))} key={type}>{profile.opportunityTypes.includes(type) && <Check size={14} />}{type}</button>)}</div><div className="settings-grid settings-grid-two settings-search-preferences"><label>Preferred award size<select value={profile.fundingAmount ?? ""} onChange={(event) => update("fundingAmount", event.target.value)}><option value="">Choose an answer</option>{fundingAmounts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label><label>Application effort<select value={profile.applicationEffort ?? ""} onChange={(event) => update("applicationEffort", event.target.value)}><option value="">Choose an answer</option>{applicationEfforts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label></div><label className="settings-exclusions">Anything you don&apos;t want to see?<input value={profile.exclusions.join(", ")} onChange={(event) => update("exclusions", event.target.value.split(",").map((value) => value.trim()).filter(Boolean))} placeholder="e.g. awards requiring a separate reference" /></label></section>

      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">ACCOUNT</p><h2>Session</h2></div></div><button className="settings-signout" type="button" onClick={() => void signOut()}><LogOut size={15} />Sign out</button></section>
```

Insert a new section between them, so the file reads:

```tsx
      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">YOUR FUNDING SEARCH</p><h2>Scholarship routes</h2><p>Choose the kinds of funding and application effort you want QScout to compare.</p></div></div><div className="settings-chips">{scholarshipTypes.map((type) => <button type="button" className={profile.opportunityTypes.includes(type) ? "selected" : ""} onClick={() => update("opportunityTypes", toggle(profile.opportunityTypes, type))} key={type}>{profile.opportunityTypes.includes(type) && <Check size={14} />}{type}</button>)}</div><div className="settings-grid settings-grid-two settings-search-preferences"><label>Preferred award size<select value={profile.fundingAmount ?? ""} onChange={(event) => update("fundingAmount", event.target.value)}><option value="">Choose an answer</option>{fundingAmounts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label><label>Application effort<select value={profile.applicationEffort ?? ""} onChange={(event) => update("applicationEffort", event.target.value)}><option value="">Choose an answer</option>{applicationEfforts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label></div><label className="settings-exclusions">Anything you don&apos;t want to see?<input value={profile.exclusions.join(", ")} onChange={(event) => update("exclusions", event.target.value.split(",").map((value) => value.trim()).filter(Boolean))} placeholder="e.g. awards requiring a separate reference" /></label></section>

      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">NOTIFICATIONS</p><h2>Deadline reminders</h2><p>A one-time email about 7 days before a saved scholarship's deadline.</p></div></div><div className="settings-chips"><button type="button" className={profile.deadlineRemindersEnabled ? "selected" : ""} onClick={() => update("deadlineRemindersEnabled", !profile.deadlineRemindersEnabled)}>{profile.deadlineRemindersEnabled && <Check size={14} />}Email me before a saved deadline</button></div></section>

      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">ACCOUNT</p><h2>Session</h2></div></div><button className="settings-signout" type="button" onClick={() => void signOut()}><LogOut size={15} />Sign out</button></section>
```

This reuses the existing `.settings-chips button` / `.selected` CSS already defined in `app/globals.css` for the eligibility-groups and scholarship-types chips — no new CSS needed.

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`.

- [ ] **Step 6: Manually verify the toggle**

With `npm run dev` running and Task 1's migration applied:
1. Sign in, open `/settings`, confirm the new "Deadline reminders" section appears between "Scholarship routes" and "Session", and the toggle shows as on (selected/checked) by default for an existing account.
2. Click the toggle off, click "Save changes", reload `/settings`, and confirm it's still off (persisted).
3. Click it back on, save, reload, and confirm it's on again.

- [ ] **Step 7: Commit**

```bash
git add app/lib/profile.ts app/settings/page.tsx
git commit -m "Add Settings toggle for deadline reminder emails"
```

---

### Task 6: Cron route, schedule, and env vars

**Files:**
- Create: `app/api/cron/deadline-reminders/route.ts`
- Create: `vercel.json`
- Modify: `.env.example`

**Interfaces:**
- Consumes: `getSupabaseAdminClient` (Task 3), `findQualifyingReminders`/`SavedReminderRow` (Task 2), `sendReminderEmail` (Task 4), `CatalogueAward` (existing, `app/lib/catalogue-matching.ts`), the `/api/scholarships` route's existing JSON shape (`{ sourceUrl, fetchedAt, scholarships: CatalogueAward[] }`).
- Produces: the `GET /api/cron/deadline-reminders` endpoint. Nothing later in this plan depends on it — it's the final integration point.

- [ ] **Step 1: Create the cron route**

Create `app/api/cron/deadline-reminders/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../../lib/supabase-admin";
import { findQualifyingReminders, type SavedReminderRow } from "../../../lib/deadline-reminders";
import { sendReminderEmail } from "../../../lib/reminder-email";
import type { CatalogueAward } from "../../../lib/catalogue-matching";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[deadline-reminders] Supabase admin client is not configured (missing env vars)");
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  const { data: savedRows, error: queryError } = await supabase
    .from("saved_scholarships")
    .select("id, user_id, award_id, profiles!inner(deadline_reminders_enabled)")
    .eq("award_kind", "catalogue")
    .is("reminder_sent_at", null)
    .eq("profiles.deadline_reminders_enabled", true);

  if (queryError || !savedRows) {
    console.error("[deadline-reminders] Failed to query saved_scholarships:", queryError);
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  const siteUrl = process.env.SITE_URL ?? `https://${process.env.VERCEL_URL ?? "localhost:3000"}`;
  const catalogueResponse = await fetch(`${siteUrl}/api/scholarships`);
  if (!catalogueResponse.ok) {
    console.error(`[deadline-reminders] Failed to fetch /api/scholarships: ${catalogueResponse.status}`);
    return NextResponse.json({ checked: 0, sent: 0 });
  }
  const catalogueData: { scholarships: CatalogueAward[] } = await catalogueResponse.json();
  const catalogue = new Map(catalogueData.scholarships.map((award) => [award.id, award]));

  const rows: SavedReminderRow[] = savedRows.map((row) => ({ userId: row.user_id as string, awardId: row.award_id as string }));
  const qualifying = findQualifyingReminders(rows, catalogue);

  let sent = 0;
  for (const reminder of qualifying) {
    const { data: userData, error: userError } = await supabase.auth.admin.getUserById(reminder.userId);
    const email = userData?.user?.email;
    if (userError || !email) {
      console.error(`[deadline-reminders] Could not resolve email for user ${reminder.userId}:`, userError);
      continue;
    }

    const delivered = await sendReminderEmail(email, { award: reminder.award, deadlineText: reminder.deadlineText, daysUntil: reminder.daysUntil });
    if (!delivered) {
      console.error(`[deadline-reminders] Resend send failed for award ${reminder.award.id}, user ${reminder.userId}`);
      continue;
    }

    const matchingRow = savedRows.find((row) => row.user_id === reminder.userId && row.award_id === reminder.award.id);
    if (matchingRow) {
      await supabase.from("saved_scholarships").update({ reminder_sent_at: new Date().toISOString() }).eq("id", matchingRow.id as string);
    }
    sent++;
  }

  return NextResponse.json({ checked: qualifying.length, sent });
}
```

Note on the Supabase query in this step: `profiles!inner(deadline_reminders_enabled)` is PostgREST's embedded-resource join syntax (an inner join on the `saved_scholarships.user_id -> profiles.id` foreign key), and `.eq("profiles.deadline_reminders_enabled", true)` filters on that embedded column. This is standard Supabase JS client syntax, but verify it against the real project in Step 5 below. If it doesn't behave as expected (some Supabase JS client versions require the filter written as `.eq("profiles.deadline_reminders_enabled", true)` to instead be passed differently, or the embed needs an explicit foreign-key hint), replace the query with this two-step equivalent, which avoids the embedded-filter syntax entirely:

```ts
  const { data: enabledProfiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id")
    .eq("deadline_reminders_enabled", true);
  if (profilesError || !enabledProfiles) return NextResponse.json({ checked: 0, sent: 0 });
  const enabledUserIds = enabledProfiles.map((p) => p.id as string);

  const { data: savedRows, error: queryError } = await supabase
    .from("saved_scholarships")
    .select("id, user_id, award_id")
    .eq("award_kind", "catalogue")
    .is("reminder_sent_at", null)
    .in("user_id", enabledUserIds);
```

This replaces the single `.select("id, user_id, award_id, profiles!inner(deadline_reminders_enabled)")` query above it — use one approach or the other, not both.

- [ ] **Step 2: Create `vercel.json`**

Create `vercel.json` at the repo root:

```json
{
  "crons": [
    { "path": "/api/cron/deadline-reminders", "schedule": "0 13 * * *" }
  ]
}
```

- [ ] **Step 3: Add the new env vars to `.env.example`**

In `.env.example`, add these lines (grouped near the existing `SUPABASE_SERVICE_ROLE_KEY` line, since they're all used by this feature):

```env
RESEND_API_KEY=
REMINDER_EMAIL_FROM=
CRON_SECRET=
SITE_URL=
```

- [ ] **Step 4: Type-check**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`.

- [ ] **Step 5: Manually verify the route**

This step needs real Supabase and Resend credentials in `.env.local` (`SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `REMINDER_EMAIL_FROM` set to a Resend test-mode sender, `CRON_SECRET` set to any string). If those aren't available in this environment, say so explicitly in the report rather than skipping the step silently — don't claim it was verified if it wasn't.

1. In the Supabase project, manually set a test account's saved catalogue award to have a deadline within 7 days (either pick a real award whose deadline currently falls in that window, or temporarily edit test data) and confirm `reminder_sent_at` is null and `deadline_reminders_enabled` is true for that account.
2. With `npm run dev` running, trigger the route directly:
   ```bash
   curl -H "Authorization: Bearer YOUR_CRON_SECRET" http://localhost:3000/api/cron/deadline-reminders
   ```
3. Confirm the response is `{"checked":N,"sent":M}` with `M >= 1`, the test email arrives (Resend test mode only delivers to the account's own signup address — confirm the email account used for the test matches that), and the email's subject/body/links look correct.
4. Query the `saved_scholarships` row in Supabase and confirm `reminder_sent_at` is now set.
5. Trigger the route a second time with the same curl command and confirm the response no longer counts that row (`checked`/`sent` reflect nothing for it) — proving the send-once behavior works.
6. Turn the test account's Settings toggle off (Task 5), reset `reminder_sent_at` to null for the test row, trigger the route again, and confirm the row is excluded — proving the opt-out is respected.

- [ ] **Step 6: Commit**

```bash
git add app/api/cron/deadline-reminders/route.ts vercel.json .env.example
git commit -m "Add deadline reminder cron route and Vercel Cron schedule"
```

---

## Verification

1. `npx tsc --noEmit -p .` — run at the end of every task; must be clean at every commit.
2. `node scripts/check-deadline-reminders.mts` and `node scripts/check-reminder-email.mts` — both must pass (Tasks 2 and 4).
3. The manual Settings toggle check (Task 5, Step 6) and the manual cron route check (Task 6, Step 5) — the two behaviors no self-check script can exercise (real persistence round-trip, real email delivery).
4. Confirm `git diff --check` is clean before each commit.
5. Confirm no `RESEND_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or `CRON_SECRET` value is ever committed to `.env.example` (it must stay a template with empty values) or logged in any code path.
