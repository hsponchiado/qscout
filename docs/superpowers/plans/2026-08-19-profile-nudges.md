# Profile-Completeness Nudges Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give students a reason to return to QScout before they've started applying, by surfacing catalogue awards that are close to becoming a strong match ("quick wins") via an in-app banner and a weekly digest email.

**Architecture:** A single new pure function, `findQuickWins`, reuses the existing match-score/checklist engine (`app/lib/catalogue-matching.ts`) to identify "review"-status awards with at most 2 unresolved checklist signals. The in-app banner on `/scholarships` calls it with the student's live client-side profile context; a new weekly cron route calls it server-side per student using only their stored onboarding profile (per-award answers are device-local and unavailable server-side — an accepted, existing constraint).

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Supabase, Resend.

## Global Constraints

- Scope is catalogue awards only — the 7 static scholarships are not scanned, matching the existing boundary already used by the deadline-reminder pipeline and chat grounding.
- The weekly email computes quick wins using only the student's stored onboarding profile (`findQuickWins` is always called with `answers = {}`) — per-award eligibility answers are device-local and never reach the server. The in-app banner, which does have access to real per-award answers via existing client state, is more accurate; this staleness gap is accepted, not a bug to fix here.
- No new filter/tab/sort integration on `/scholarships` — the banner is a standalone list of links to `/eligibility`, not a new view of the existing catalogue grid.
- No dedup/one-shot suppression on the email — it's an intentionally recurring weekly nudge, unlike the deadline reminder's one-shot `reminder_sent_at` flag.
- New `profile_nudge_emails_enabled` boolean column on `profiles`, defaulting to `true` (opt-out), matching the existing `deadline_reminders_enabled` convention exactly.
- Follow this repo's existing testing convention: assert-based `scripts/check-*.mts` scripts, no test framework. No automated coverage for the cron route's Supabase iteration, the Settings toggle, or the in-app banner UI — verified manually instead, matching every other feature in this project.
- Verification before each task's commit: `npm run build` and `npx eslint app scripts` must both pass clean (0 errors; pre-existing warnings in files this plan doesn't touch are fine).

Spec: `docs/superpowers/specs/2026-08-19-profile-nudges-design.md`

**Note for whoever finishes this branch:** after merging, the SQL in Task 3 Step 1 needs to be run against the production Supabase project's SQL editor **before** this code is deployed, same as every previous schema change in this project — `app/lib/profile.ts`'s `loadProfile` would otherwise silently treat the missing column as absent data (its existing `?? true` fallback masks a missing-column error the same way it does for `deadline_reminders_enabled` today), which is low-risk here (defaults to enabled either way) but the cron route's own Supabase query for `profile_nudge_emails_enabled` would fail outright if the column doesn't exist. Apply the migration first, deploy second.

---

### Task 1: Quick-wins matching function

**Files:**
- Modify: `app/lib/catalogue-matching.ts`
- Modify: `scripts/check-catalogue-checklist.mts`

**Interfaces:**
- Consumes: existing `catalogueEvaluation`, `catalogueChecklist`, `CatalogueAward`, `ScholarshipContext` from the same file.
- Produces: `export function findQuickWins(catalogue: CatalogueAward[], context: ScholarshipContext): CatalogueAward[]` — Tasks 4 and 5 both import and call this directly.

- [ ] **Step 1: Add `findQuickWins` to `app/lib/catalogue-matching.ts`**

Find the exact final lines of the file:

```ts
export function catalogueEvaluation(award: CatalogueAward, context: ScholarshipContext, answers: Record<string, AnswerValue>): Evaluation {
  if (!initiallyLooksEligible(award, context)) return { status: "not-eligible", reason: "Based on your program, year, study stage, or residency, this award does not look like a likely fit, so QScout is not asking the extra questions." };
  const questions = catalogueQuestions(award);
  const answered = questions.filter((question) => answers[question.id]);
  if (answered.some((question) => answers[question.id] === "no")) return { status: "not-eligible", reason: "One of the award’s key conditions does not appear to match your answers." };
  if (questions.length > 0 && answered.length === questions.length && questions.every((question) => answers[question.id] === "yes")) return { status: "match", reason: "Your answers match the key conditions QScout detected in this award’s published description." };
  return { status: "review", reason: questions.length > 0 ? "This award looks possible. Answer the questions to narrow the result." : "This award looks possible, but its published description needs a manual review of the full details." };
}
```

Add this new function directly after it (at the end of the file):

```ts

export function findQuickWins(catalogue: CatalogueAward[], context: ScholarshipContext): CatalogueAward[] {
  return catalogue.filter((award) => {
    const evaluation = catalogueEvaluation(award, context, {});
    if (evaluation.status !== "review") return false;
    const checklist = catalogueChecklist(award, context, {});
    return checklist.filter((item) => item.status === "unknown").length <= 2;
  });
}
```

- [ ] **Step 2: Extend `scripts/check-catalogue-checklist.mts` with `findQuickWins` tests**

Find the import block:

```ts
import {
  catalogueChecklist,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueConfidence,
  emptyContext,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "../app/lib/catalogue-matching.ts";
```

Replace with:

```ts
import {
  catalogueChecklist,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueConfidence,
  emptyContext,
  findQuickWins,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "../app/lib/catalogue-matching.ts";
```

Find the end of the file:

```ts
check(
  "a \"no\" answer flips catalogueEvaluation to not-eligible (the invariant catalogueChecklist's design depends on)",
  catalogueEvaluation(noAnswerAward, baseContext, noAnswers).status === "not-eligible"
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

Replace with:

```ts
check(
  "a \"no\" answer flips catalogueEvaluation to not-eligible (the invariant catalogueChecklist's design depends on)",
  catalogueEvaluation(noAnswerAward, baseContext, noAnswers).status === "not-eligible"
);

// findQuickWins: an award with a generic description (no detected signals) has
// an empty checklist (0 unknown items, well within the "at most 2" bar) and
// evaluates to "review" (no signals detected means no questions were generated,
// so catalogueEvaluation falls through to its "review" default) — a quick win.
const quickWinAward = makeAward("quick-win-award", "Please visit the official website for more information.");
check(
  "an award with an empty checklist and review status is a quick win",
  findQuickWins([quickWinAward], baseContext).some((award) => award.id === "quick-win-award")
);

// findQuickWins: an award whose audience is restricted to entering-undergrad
// students fails initiallyLooksEligible for baseContext (studyStage:
// "current-undergrad"), so catalogueEvaluation returns "not-eligible" —
// excluded regardless of its checklist.
const enteringOnlyAward: CatalogueAward = { ...makeAward("entering-only-award", "Please visit the official website for more information."), audience: "entering-undergrad" };
check(
  "an award restricted to entering-undergrad students is excluded when the context is a current-undergrad student",
  !findQuickWins([enteringOnlyAward], baseContext).some((award) => award.id === "entering-only-award")
);

// findQuickWins filters a mixed catalogue down to exactly the qualifying awards.
const mixedCatalogueResults = findQuickWins([quickWinAward, enteringOnlyAward], baseContext);
check("a mixed catalogue returns only the qualifying quick win", mixedCatalogueResults.length === 1 && mixedCatalogueResults[0].id === "quick-win-award");

// findQuickWins on an empty catalogue returns an empty list.
check("an empty catalogue returns an empty quick-wins list", findQuickWins([], baseContext).length === 0);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 3: Run the check script**

```bash
npx tsx scripts/check-catalogue-checklist.mts
```

Expected: every `check(...)` line prints `PASS:`, ending in `All checks passed.` with exit code 0.

- [ ] **Step 4: Build and lint**

```bash
npm run build
npx eslint app scripts
```

Expected: both pass clean.

- [ ] **Step 5: Commit**

```bash
git add app/lib/catalogue-matching.ts scripts/check-catalogue-checklist.mts
git commit -m "Add findQuickWins to identify awards close to becoming a match"
```

---

### Task 2: Profile nudge email content

**Files:**
- Create: `app/lib/profile-nudge-email.ts`
- Create: `scripts/check-profile-nudge-email.mts`

**Interfaces:**
- Consumes: `CatalogueAward` type from `app/lib/catalogue-matching.ts`; `getSiteUrl` from `app/lib/site-url.ts`.
- Produces: `export type ProfileNudgeEmailInput = { quickWins: CatalogueAward[] }`; `export function buildProfileNudgeEmail(input: ProfileNudgeEmailInput): { subject: string; html: string }`; `export async function sendProfileNudgeEmail(to: string, input: ProfileNudgeEmailInput): Promise<boolean>` — Task 4 imports and calls `sendProfileNudgeEmail`.

- [ ] **Step 1: Create `app/lib/profile-nudge-email.ts`**

```ts
import type { CatalogueAward } from "./catalogue-matching";
import { getSiteUrl } from "./site-url";

export type ProfileNudgeEmailInput = { quickWins: CatalogueAward[] };

export function buildProfileNudgeEmail(input: ProfileNudgeEmailInput): { subject: string; html: string } {
  const { quickWins } = input;
  const siteUrl = getSiteUrl();
  const count = quickWins.length;
  const subject = `${count} scholarship${count === 1 ? "" : "s"} close to a match on QScout`;
  const listItems = quickWins.slice(0, 5).map((award) => `<li><a href="${siteUrl}/eligibility?kind=catalogue&id=${encodeURIComponent(award.id)}">${award.title}</a></li>`).join("\n    ");
  const html = `
    <p>Hi,</p>
    <p>You have <strong>${count}</strong> scholarship${count === 1 ? "" : "s"} that ${count === 1 ? "is" : "are"} close to becoming a strong match — just a couple more questions to answer:</p>
    <ul>
    ${listItems}
    </ul>
    <p><a href="${siteUrl}/scholarships">Open QScout</a></p>
    <p>QScout is not affiliated with, endorsed by, or operated by Queen's University. This is guidance, not a final decision — always confirm details on the official page before applying.</p>
    <p>Don't want these emails? Turn them off any time in <a href="${siteUrl}/settings">Settings</a>.</p>
  `.trim();
  return { subject, html };
}

export async function sendProfileNudgeEmail(to: string, input: ProfileNudgeEmailInput): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromAddress = process.env.REMINDER_EMAIL_FROM;
  if (!apiKey || !fromAddress) return false;
  const { subject, html } = buildProfileNudgeEmail(input);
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

- [ ] **Step 2: Create `scripts/check-profile-nudge-email.mts`**

```ts
// Run with: npx tsx scripts/check-profile-nudge-email.mts (plain "node" can't resolve profile-nudge-email.ts's extensionless import of ./site-url)
import { buildProfileNudgeEmail } from "../app/lib/profile-nudge-email.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

function makeAward(id: string, title: string): CatalogueAward {
  return { id, section: "Open to All Students", title, details: "", sourceUrl: "https://example.com", sourceLabel: "Test source", applicationRequired: true };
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

const oneAward = [makeAward("award-1", "Test Memorial Scholarship")];
const oneResult = buildProfileNudgeEmail({ quickWins: oneAward });
check("singular subject for 1 quick win", oneResult.subject.startsWith("1 scholarship close to a match"));
check("singular body wording for 1 quick win", oneResult.html.includes("scholarship that is close to becoming"));
check("body links to the award's QScout eligibility page", oneResult.html.includes("/eligibility?kind=catalogue&id=award-1"));
check("body includes the award title", oneResult.html.includes("Test Memorial Scholarship"));
check("body links to the QScout homepage with 'Open QScout' text", oneResult.html.includes(">Open QScout<"));

const twoAwards = [makeAward("award-1", "First Award"), makeAward("award-2", "Second Award")];
const twoResult = buildProfileNudgeEmail({ quickWins: twoAwards });
check("plural subject for 2 quick wins", twoResult.subject.startsWith("2 scholarships close to a match"));
check("plural body wording for 2 quick wins", twoResult.html.includes("scholarships that are close to becoming"));
check("body includes both award titles", twoResult.html.includes("First Award") && twoResult.html.includes("Second Award"));

const sevenAwards = Array.from({ length: 7 }, (_, i) => makeAward(`award-${i}`, `Award ${i}`));
const sevenResult = buildProfileNudgeEmail({ quickWins: sevenAwards });
check("subject counts all 7 even though only 5 are listed", sevenResult.subject.startsWith("7 scholarships close to a match"));
check("body lists only the first 5 award titles", sevenResult.html.includes("Award 4") && !sevenResult.html.includes("Award 5"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 3: Run the check script**

```bash
npx tsx scripts/check-profile-nudge-email.mts
```

Expected: every `check(...)` line prints `PASS:`, ending in `All checks passed.` with exit code 0.

- [ ] **Step 4: Build and lint**

```bash
npm run build
npx eslint app scripts
```

Expected: both pass clean.

- [ ] **Step 5: Commit**

```bash
git add app/lib/profile-nudge-email.ts scripts/check-profile-nudge-email.mts
git commit -m "Add profile nudge email content builder"
```

---

### Task 3: Data model and Settings toggle

**Files:**
- Modify: `supabase/schema.sql`
- Modify: `app/lib/profile.ts`
- Modify: `app/settings/page.tsx`

**Interfaces:**
- Consumes: nothing from Tasks 1-2.
- Produces: `StudentProfile` (in `app/lib/profile.ts`) gains `profileNudgeEmailsEnabled?: boolean`, loaded/saved through the existing `loadProfile`/`saveProfile` functions. Task 4's cron route queries the new `profile_nudge_emails_enabled` column directly via the Supabase admin client (does not import from `profile.ts`, which is `"use client"`).

- [ ] **Step 1: Add the schema column**

In `supabase/schema.sql`, find this existing line:

```sql
alter table profiles add column if not exists deadline_reminders_enabled boolean not null default true;
```

Add this line directly after it:

```sql
alter table profiles add column if not exists profile_nudge_emails_enabled boolean not null default true;
```

- [ ] **Step 2: Add the field to `StudentProfile` in `app/lib/profile.ts`**

Find:

```ts
  fundingAmount?: string;
  applicationEffort?: string;
  deadlineRemindersEnabled?: boolean;
};
```

Replace with:

```ts
  fundingAmount?: string;
  applicationEffort?: string;
  deadlineRemindersEnabled?: boolean;
  profileNudgeEmailsEnabled?: boolean;
};
```

- [ ] **Step 3: Load it in `loadProfile`**

Find:

```ts
    fundingAmount: data.funding_amount ?? undefined,
    applicationEffort: data.application_effort ?? undefined,
    deadlineRemindersEnabled: data.deadline_reminders_enabled ?? true,
  };
```

Replace with:

```ts
    fundingAmount: data.funding_amount ?? undefined,
    applicationEffort: data.application_effort ?? undefined,
    deadlineRemindersEnabled: data.deadline_reminders_enabled ?? true,
    profileNudgeEmailsEnabled: data.profile_nudge_emails_enabled ?? true,
  };
```

- [ ] **Step 4: Save it in `saveProfile`**

Find:

```ts
    funding_amount: profile.fundingAmount ?? null,
    application_effort: profile.applicationEffort ?? null,
    deadline_reminders_enabled: profile.deadlineRemindersEnabled ?? true,
  };
```

Replace with:

```ts
    funding_amount: profile.fundingAmount ?? null,
    application_effort: profile.applicationEffort ?? null,
    deadline_reminders_enabled: profile.deadlineRemindersEnabled ?? true,
    profile_nudge_emails_enabled: profile.profileNudgeEmailsEnabled ?? true,
  };
```

Do NOT add this field to the legacy fallback upsert object further down in the same function — that object intentionally excludes every optional/newer column (including `deadline_reminders_enabled`, which isn't there either), and stays that way as the pre-migration compatibility path.

- [ ] **Step 5: Add the Settings toggle**

In `app/settings/page.tsx`, find the existing deadline-reminders toggle section:

```tsx
      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">NOTIFICATIONS</p><h2>Deadline reminders</h2><p>A one-time email about 7 days before a saved scholarship&apos;s deadline.</p></div></div><div className="settings-chips"><button type="button" className={profile.deadlineRemindersEnabled ? "selected" : ""} onClick={() => update("deadlineRemindersEnabled", !profile.deadlineRemindersEnabled)}>{profile.deadlineRemindersEnabled && <Check size={14} />}Email me before a saved deadline</button></div></section>
```

Replace with (adds a new section directly after it):

```tsx
      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">NOTIFICATIONS</p><h2>Deadline reminders</h2><p>A one-time email about 7 days before a saved scholarship&apos;s deadline.</p></div></div><div className="settings-chips"><button type="button" className={profile.deadlineRemindersEnabled ? "selected" : ""} onClick={() => update("deadlineRemindersEnabled", !profile.deadlineRemindersEnabled)}>{profile.deadlineRemindersEnabled && <Check size={14} />}Email me before a saved deadline</button></div></section>
      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">NOTIFICATIONS</p><h2>Profile nudges</h2><p>A weekly email when scholarships are close to becoming a match.</p></div></div><div className="settings-chips"><button type="button" className={profile.profileNudgeEmailsEnabled ? "selected" : ""} onClick={() => update("profileNudgeEmailsEnabled", !profile.profileNudgeEmailsEnabled)}>{profile.profileNudgeEmailsEnabled && <Check size={14} />}Email me weekly quick-win scholarships</button></div></section>
```

- [ ] **Step 6: Build and lint**

```bash
npm run build
npx eslint app scripts
```

Expected: both pass clean.

- [ ] **Step 7: Commit**

```bash
git add supabase/schema.sql app/lib/profile.ts app/settings/page.tsx
git commit -m "Add profile_nudge_emails_enabled setting"
```

---

### Task 4: Weekly cron route

**Files:**
- Create: `app/api/cron/profile-nudges/route.ts`
- Modify: `vercel.json`

**Interfaces:**
- Consumes: `findQuickWins`, `emptyContext`, `CatalogueAward`, `ScholarshipContext` from `app/lib/catalogue-matching.ts` (Task 1); `sendProfileNudgeEmail` from `app/lib/profile-nudge-email.ts` (Task 2); the `profile_nudge_emails_enabled` column (Task 3); `getSupabaseAdminClient` from `app/lib/supabase-admin.ts`; `getSiteUrl` from `app/lib/site-url.ts`.
- Produces: `GET /api/cron/profile-nudges`, bearer-token-gated the same way as the existing `/api/cron/deadline-reminders`.

- [ ] **Step 1: Create `app/api/cron/profile-nudges/route.ts`**

```ts
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../../lib/supabase-admin";
import { emptyContext, findQuickWins, type CatalogueAward, type ScholarshipContext } from "../../../lib/catalogue-matching";
import { sendProfileNudgeEmail } from "../../../lib/profile-nudge-email";
import { getSiteUrl } from "../../../lib/site-url";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[profile-nudges] Supabase admin client is not configured (missing env vars)");
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  const { data: profileRows, error: queryError } = await supabase
    .from("profiles")
    .select("id, program, year_of_study, career_interests, skills, excluded_types, study_stage, academic_standing, financial_need, residency, eligibility_groups, funding_amount, application_effort")
    .eq("profile_nudge_emails_enabled", true);

  if (queryError || !profileRows) {
    console.error("[profile-nudges] Failed to query profiles:", queryError);
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  const siteUrl = getSiteUrl();
  let catalogueData: { scholarships: CatalogueAward[] };
  try {
    const catalogueResponse = await fetch(`${siteUrl}/api/scholarships`);
    if (!catalogueResponse.ok) {
      console.error(`[profile-nudges] Failed to fetch /api/scholarships: ${catalogueResponse.status}`);
      return NextResponse.json({ checked: 0, sent: 0 });
    }
    catalogueData = await catalogueResponse.json();
  } catch (fetchError) {
    console.error("[profile-nudges] Failed to fetch/parse /api/scholarships:", fetchError);
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  let sent = 0;
  for (const row of profileRows) {
    const context: ScholarshipContext = {
      studyStage: row.study_stage ?? emptyContext.studyStage,
      residency: row.residency ?? emptyContext.residency,
      academicStanding: row.academic_standing ?? emptyContext.academicStanding,
      program: row.program ?? "",
      year: row.year_of_study?.toString() ?? "",
      interests: row.career_interests ?? [],
      skills: row.skills ?? [],
      opportunityTypes: [],
      exclusions: row.excluded_types ?? [],
      financialNeed: row.financial_need ?? emptyContext.financialNeed,
      eligibilityGroups: row.eligibility_groups ?? [],
      fundingAmount: row.funding_amount ?? emptyContext.fundingAmount,
      applicationEffort: row.application_effort ?? emptyContext.applicationEffort,
    };
    const quickWins = findQuickWins(catalogueData.scholarships, context);
    if (quickWins.length === 0) continue;

    const { data: userData, error: userError } = await supabase.auth.admin.getUserById(row.id as string);
    const email = userData?.user?.email;
    if (userError || !email) {
      console.error(`[profile-nudges] Could not resolve email for user ${row.id}:`, userError);
      continue;
    }

    const delivered = await sendProfileNudgeEmail(email, { quickWins });
    if (!delivered) {
      console.error(`[profile-nudges] Resend send failed for user ${row.id}`);
      continue;
    }
    sent++;
  }

  return NextResponse.json({ checked: profileRows.length, sent });
}
```

- [ ] **Step 2: Add the weekly cron schedule to `vercel.json`**

Find:

```json
{
  "crons": [
    { "path": "/api/cron/deadline-reminders", "schedule": "0 13 * * *" },
    { "path": "/api/cron/scrape-scholarships", "schedule": "0 7 * * *" }
  ]
}
```

Replace with:

```json
{
  "crons": [
    { "path": "/api/cron/deadline-reminders", "schedule": "0 13 * * *" },
    { "path": "/api/cron/scrape-scholarships", "schedule": "0 7 * * *" },
    { "path": "/api/cron/profile-nudges", "schedule": "0 13 * * 1" }
  ]
}
```

(`0 13 * * 1` = every Monday at 13:00 UTC — same hour as the existing daily deadline-reminders cron, once a week.)

- [ ] **Step 3: Build and lint**

```bash
npm run build
npx eslint app scripts
```

Expected: both pass clean. There is no automated test for this route (Supabase-dependent, matches this project's convention) — Task 5's manual verification step exercises it end-to-end.

- [ ] **Step 4: Commit**

```bash
git add app/api/cron/profile-nudges/route.ts vercel.json
git commit -m "Add weekly profile-nudges cron route"
```

---

### Task 5: In-app banner

**Files:**
- Modify: `app/scholarships/page.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Consumes: `findQuickWins` from `app/lib/catalogue-matching.ts` (Task 1).
- Produces: nothing new — this is the leaf UI consumer, the final piece of this feature.

- [ ] **Step 1: Import `findQuickWins`**

Find:

```ts
import {
  catalogueChecklist,
  catalogueConfidence,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueQuestions,
  catalogueRequirementSentences,
  emptyContext,
  initiallyLooksEligible,
  recommendedAward,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "../lib/catalogue-matching";
```

Replace with:

```ts
import {
  catalogueChecklist,
  catalogueConfidence,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueQuestions,
  catalogueRequirementSentences,
  emptyContext,
  findQuickWins,
  initiallyLooksEligible,
  recommendedAward,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "../lib/catalogue-matching";
```

If this exact import block has changed since this plan was written (e.g. its member ordering), just add `findQuickWins,` anywhere inside the same `import { ... } from "../lib/catalogue-matching";` block — it's a plain named import with no ordering requirement.

- [ ] **Step 2: Add the dismissal state**

Find:

```ts
  const [applicationStatuses, setApplicationStatuses] = useState<Map<string, ApplicationStatus>>(new Map());
```

Add directly after it:

```ts
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
```

- [ ] **Step 3: Compute the quick-wins list**

Find:

```tsx
  return <main className="scholarship-page">
    <SilkBackground speed={5} scale={1} color="#11335D" noiseIntensity={1.5} rotation={0} />
```

Replace with:

```tsx
  const quickWins = findQuickWins(catalogue, context);

  return <main className="scholarship-page">
    <SilkBackground speed={5} scale={1} color="#11335D" noiseIntensity={1.5} rotation={0} />
```

- [ ] **Step 4: Add the banner JSX**

Find:

```tsx
      <div className="scholarship-page-card-heading"><div><p className="type">PERSONALIZED ELIGIBILITY CHECK</p><h2 id="matches-title">Your scholarship workspace</h2><p className="scholarship-workspace-intro">{totalMatches} strong {totalMatches === 1 ? "match" : "matches"} so far. Complete each card’s questions to make the result more precise.</p></div><div className="scholarship-page-badge"><Sparkles size={16} />Requirements on QScout</div></div>
      <div className="scholarship-summary"><div><strong>{totalMatches}</strong><span>strong matches</span></div><div><strong>{totalReviews}</strong><span>to review</span></div><div><strong>{totalRoutes}</strong><span>funding routes</span></div></div>
```

Replace with:

```tsx
      <div className="scholarship-page-card-heading"><div><p className="type">PERSONALIZED ELIGIBILITY CHECK</p><h2 id="matches-title">Your scholarship workspace</h2><p className="scholarship-workspace-intro">{totalMatches} strong {totalMatches === 1 ? "match" : "matches"} so far. Complete each card’s questions to make the result more precise.</p></div><div className="scholarship-page-badge"><Sparkles size={16} />Requirements on QScout</div></div>
      {quickWins.length > 0 && !nudgeDismissed && <div className="scholarship-quickwins-banner"><div><Sparkles size={16} /><span>{quickWins.length} {quickWins.length === 1 ? "award is" : "awards are"} close to being a match — answer a couple more questions to find out.</span></div><details><summary>Show quick wins <ChevronDown size={15} /></summary><ul>{quickWins.slice(0, 5).map((award) => <li key={award.id}><Link href={eligibilityHref("catalogue", award.id)}>{award.title}</Link></li>)}</ul></details><button type="button" onClick={() => setNudgeDismissed(true)}>Dismiss</button></div>}
      <div className="scholarship-summary"><div><strong>{totalMatches}</strong><span>strong matches</span></div><div><strong>{totalReviews}</strong><span>to review</span></div><div><strong>{totalRoutes}</strong><span>funding routes</span></div></div>
```

- [ ] **Step 5: Add the banner CSS**

Append to `app/globals.css` (values deliberately reuse the exact `background`/`color`/`border-radius`/`font-size` already established by the existing `.scholarship-match-reason` rule for the same indigo "matcher action" visual language, rather than introducing new design-system values):

```css
.scholarship-quickwins-banner{background:var(--qc-110);border-radius:8px;color:var(--qc-98);margin:16px 0;padding:9px 10px}
.scholarship-quickwins-banner>div:first-child{align-items:flex-start;display:flex;font-size:11px;font-weight:600;gap:7px;line-height:1.4}
.scholarship-quickwins-banner details{margin-top:10px}
.scholarship-quickwins-banner summary{align-items:center;color:var(--qc-98);cursor:pointer;display:flex;font-size:11px;font-weight:700;gap:5px;list-style:none}
.scholarship-quickwins-banner summary::-webkit-details-marker{display:none}
.scholarship-quickwins-banner ul{margin:10px 0 0;padding-left:18px}
.scholarship-quickwins-banner li{font-size:11px;line-height:1.6}
.scholarship-quickwins-banner a{color:var(--qc-98);font-weight:700}
.scholarship-quickwins-banner button{background:transparent;border:0;color:var(--qc-98);cursor:pointer;font-size:11px;font-weight:700;margin-top:10px;padding:0;text-decoration:underline}
```

- [ ] **Step 6: Build and lint**

```bash
npm run build
npx eslint app scripts
```

Expected: both pass clean.

- [ ] **Step 7: Manual verification**

Requires the Task 3 schema migration applied to whichever Supabase project `npm run dev` points at.

```bash
npm run dev
```

1. Sign in with a profile that has several `"review"`-status catalogue awards with 0-2 unresolved checklist signals, open `/scholarships`, and confirm the banner appears with an accurate count.
2. Expand it and confirm the listed award titles link to the correct `/eligibility?kind=catalogue&id=...` pages.
3. Dismiss the banner, reload the page, and confirm it reappears (session-only dismissal — a fresh page load is a new session for this purely-in-memory state).
4. Confirm a profile with all-default/generic onboarding answers does not show an implausibly large count.
5. Toggle "Profile nudges" off in Settings, manually trigger `GET /api/cron/profile-nudges` with the correct `CRON_SECRET` bearer header, and confirm no email is sent for that account; toggle it back on and confirm one is sent (check the Resend dashboard or logs) when the account has at least one quick win.

- [ ] **Step 8: Commit**

```bash
git add app/scholarships/page.tsx app/globals.css
git commit -m "Add quick-wins banner to the scholarship workspace"
```
