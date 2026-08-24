# Email Unsubscribe Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a one-click, no-login-required unsubscribe link to QScout's deadline-reminder and profile-nudge emails, satisfying CASL's low-friction unsubscribe requirement.

**Architecture:** A stateless HMAC-signed token (Task 1, `app/lib/unsubscribe-token.ts`) verified by a new `GET /api/unsubscribe` route (Task 2), which both email-building modules link to from a small, muted footer line. No new database column, migration, or secret — the token is keyed on the existing `SUPABASE_SERVICE_ROLE_KEY`.

**Tech Stack:** Next.js 15 App Router, Node's built-in `crypto` module (no new dependency). This repo's convention is hand-written assert-based scripts (`scripts/check-*.mts`); files without extensionless local imports run via plain `node`, files that import `./site-url` (which has an extensionless import itself) must run via `npx tsx`.

## Global Constraints

- No new database column, migration, or environment variable — the token is derived from `SUPABASE_SERVICE_ROLE_KEY`, already available server-side.
- Per-type unsubscribe: a link in a deadline-reminder email must only affect `deadline_reminders_enabled`; a link in a nudge email must only affect `profile_nudge_emails_enabled`. Never both from one click.
- The unsubscribe link in the email body must be styled small and muted (`font-size:11px;color:#888`), not a prominent button — the existing "Settings" link remains the full-visibility option.
- Token comparison must be timing-safe (`crypto.timingSafeEqual`), with a length check first since that function throws on mismatched-length buffers rather than returning `false`.
- Do not fix the pre-existing extensionless-import issue in `app/lib/site-url.ts` — out of scope, unrelated to this feature.

---

### Task 1: Unsubscribe token module

**Files:**
- Create: `app/lib/unsubscribe-token.ts`
- Test: `scripts/check-unsubscribe-token.mts`

**Interfaces:**
- Produces: `type UnsubscribeType = "reminders" | "nudges"`; `function buildUnsubscribeToken(userId: string, type: UnsubscribeType): string`; `function verifyUnsubscribeToken(userId: string, type: UnsubscribeType, token: string): boolean` — all exported from `app/lib/unsubscribe-token.ts`. Task 2 imports all three.

- [ ] **Step 1: Write the failing test**

Create `scripts/check-unsubscribe-token.mts`:

```ts
// Run with: node scripts/check-unsubscribe-token.mts
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-secret-for-unsubscribe-token-checks";
import { buildUnsubscribeToken, verifyUnsubscribeToken } from "../app/lib/unsubscribe-token.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const token = buildUnsubscribeToken("user-1", "reminders");
check("a token verifies successfully for the exact user and type it was built for", verifyUnsubscribeToken("user-1", "reminders", token));
check("the same token fails verification against a different user id", !verifyUnsubscribeToken("user-2", "reminders", token));
check("the same token fails verification against a different type", !verifyUnsubscribeToken("user-1", "nudges", token));
check("an arbitrary garbage string fails verification", !verifyUnsubscribeToken("user-1", "reminders", "not-a-real-token"));

const nudgesToken = buildUnsubscribeToken("user-1", "nudges");
check("tokens for the same user but different types are different", nudgesToken !== token);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node scripts/check-unsubscribe-token.mts`

Expected: FAIL — `Cannot find module '../app/lib/unsubscribe-token.ts'` (the file doesn't exist yet).

- [ ] **Step 3: Write the implementation**

Create `app/lib/unsubscribe-token.ts`:

```ts
import { createHmac, timingSafeEqual } from "crypto";

export type UnsubscribeType = "reminders" | "nudges";

function secret(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required to build or verify unsubscribe tokens.");
  return key;
}

export function buildUnsubscribeToken(userId: string, type: UnsubscribeType): string {
  return createHmac("sha256", secret()).update(`${userId}:${type}`).digest("hex");
}

export function verifyUnsubscribeToken(userId: string, type: UnsubscribeType, token: string): boolean {
  const expected = buildUnsubscribeToken(userId, type);
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(token);
  if (expectedBuffer.length !== providedBuffer.length) return false;
  return timingSafeEqual(expectedBuffer, providedBuffer);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node scripts/check-unsubscribe-token.mts`

Expected: `All checks passed.` with zero failures.

- [ ] **Step 5: Verify and commit**

Run:
```bash
npm run build
npm run lint
git diff --check
```

Expected: clean build, no new lint errors, no whitespace errors.

```bash
git add app/lib/unsubscribe-token.ts scripts/check-unsubscribe-token.mts
git commit -m "feat: add HMAC-signed unsubscribe token module"
```

---

### Task 2: Unsubscribe route and email integration

**Files:**
- Create: `app/api/unsubscribe/route.ts`
- Modify: `app/lib/reminder-email.ts`
- Modify: `app/lib/profile-nudge-email.ts`
- Modify: `app/api/cron/deadline-reminders/route.ts`
- Modify: `app/api/cron/profile-nudges/route.ts`
- Modify (tests): `scripts/check-reminder-email.mts`, `scripts/check-profile-nudge-email.mts`

**Interfaces:**
- Consumes: `buildUnsubscribeToken`, `verifyUnsubscribeToken`, `type UnsubscribeType` from `app/lib/unsubscribe-token.ts` (Task 1).
- Produces: `GET /api/unsubscribe?u=<userId>&t=<reminders|nudges>&s=<token>` route; `ReminderEmailInput` and `ProfileNudgeEmailInput` both gain a required `userId: string` field.

- [ ] **Step 1: Write the failing tests for both email builders**

In `scripts/check-reminder-email.mts`, every existing `ReminderEmailInput` literal needs a `userId` field added. Find each of these five input literals:

```ts
const sevenDaysInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 7 };
```
```ts
const oneDayInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 1 };
```
```ts
const todayInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 0 };
```
```ts
const notStartedInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 7, applicationStatus: "not-started" };
```
```ts
const inProgressInput: ReminderEmailInput = { award: makeAward(), deadlineText: "31st March", daysUntil: 7, applicationStatus: "in-progress" };
```

Replace each with the same literal plus `userId: "test-user-id"` as the first field, e.g.:

```ts
const sevenDaysInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 7 };
```
```ts
const oneDayInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 1 };
```
```ts
const todayInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 0 };
```
```ts
const notStartedInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 7, applicationStatus: "not-started" };
```
```ts
const inProgressInput: ReminderEmailInput = { userId: "test-user-id", award: makeAward(), deadlineText: "31st March", daysUntil: 7, applicationStatus: "in-progress" };
```

Then, immediately before the file's final `if (failures > 0) {` block, add:

```ts
check("body contains a working unsubscribe link scoped to reminders", sevenDaysResult.html.includes("/api/unsubscribe?u=test-user-id&t=reminders&s="));
check("body still links to Settings for full preference control", sevenDaysResult.html.includes(">Settings</a>"));
```

In `scripts/check-profile-nudge-email.mts`, every existing `buildProfileNudgeEmail` call needs a `userId` field. Find:

```ts
const oneResult = buildProfileNudgeEmail({ quickWins: oneAward });
```
```ts
const twoResult = buildProfileNudgeEmail({ quickWins: twoAwards });
```
```ts
const sevenResult = buildProfileNudgeEmail({ quickWins: sevenAwards });
```

Replace each with:

```ts
const oneResult = buildProfileNudgeEmail({ userId: "test-user-id", quickWins: oneAward });
```
```ts
const twoResult = buildProfileNudgeEmail({ userId: "test-user-id", quickWins: twoAwards });
```
```ts
const sevenResult = buildProfileNudgeEmail({ userId: "test-user-id", quickWins: sevenAwards });
```

Then, immediately before that file's final `if (failures > 0) {` block, add:

```ts
check("body contains a working unsubscribe link scoped to nudges", oneResult.html.includes("/api/unsubscribe?u=test-user-id&t=nudges&s="));
```

- [ ] **Step 2: Run both tests to verify they fail**

Run:
```bash
npx tsx scripts/check-reminder-email.mts
npx tsx scripts/check-profile-nudge-email.mts
```

Expected: both fail at the new type-checking stage — `ReminderEmailInput`/`buildProfileNudgeEmail`'s parameter type doesn't yet require or accept `userId`, so this is a TypeScript error (`tsx` reports it as a runtime failure since it type-checks on the fly), not a normal assertion failure. That's expected — the type doesn't exist yet.

- [ ] **Step 3: Update the email-building modules**

In `app/lib/reminder-email.ts`, find:

```ts
import type { CatalogueAward } from "./catalogue-matching";
import type { ApplicationStatus } from "./saved-scholarships";
import { getSiteUrl } from "./site-url";

export type ReminderEmailInput = { award: CatalogueAward; deadlineText: string; daysUntil: number; applicationStatus?: ApplicationStatus };

export function buildReminderEmail(input: ReminderEmailInput): { subject: string; html: string } {
  const { award, deadlineText, daysUntil, applicationStatus } = input;
  const siteUrl = getSiteUrl();
```

Replace it with:

```ts
import type { CatalogueAward } from "./catalogue-matching";
import type { ApplicationStatus } from "./saved-scholarships";
import { getSiteUrl } from "./site-url";
import { buildUnsubscribeToken } from "./unsubscribe-token";

export type ReminderEmailInput = { userId: string; award: CatalogueAward; deadlineText: string; daysUntil: number; applicationStatus?: ApplicationStatus };

export function buildReminderEmail(input: ReminderEmailInput): { subject: string; html: string } {
  const { userId, award, deadlineText, daysUntil, applicationStatus } = input;
  const siteUrl = getSiteUrl();
  const unsubscribeUrl = `${siteUrl}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=reminders&s=${buildUnsubscribeToken(userId, "reminders")}`;
```

Then, in the same file, find:

```ts
    <p>Don't want these emails? Turn them off any time in <a href="${siteUrl}/settings">Settings</a>.</p>
  `.trim();
```

Replace it with:

```ts
    <p style="font-size:11px;color:#888">Don't want these emails? <a href="${unsubscribeUrl}" style="color:#888">Unsubscribe</a> or manage all preferences in <a href="${siteUrl}/settings" style="color:#888">Settings</a>.</p>
  `.trim();
```

`sendReminderEmail` needs no changes — it already just spreads `input` through to `buildReminderEmail`, and the updated `ReminderEmailInput` type flows through automatically.

In `app/lib/profile-nudge-email.ts`, find:

```ts
import type { CatalogueAward } from "./catalogue-matching";
import { getSiteUrl } from "./site-url";

export type ProfileNudgeEmailInput = { quickWins: CatalogueAward[] };

export function buildProfileNudgeEmail(input: ProfileNudgeEmailInput): { subject: string; html: string } {
  const { quickWins } = input;
  const siteUrl = getSiteUrl();
```

Replace it with:

```ts
import type { CatalogueAward } from "./catalogue-matching";
import { getSiteUrl } from "./site-url";
import { buildUnsubscribeToken } from "./unsubscribe-token";

export type ProfileNudgeEmailInput = { userId: string; quickWins: CatalogueAward[] };

export function buildProfileNudgeEmail(input: ProfileNudgeEmailInput): { subject: string; html: string } {
  const { userId, quickWins } = input;
  const siteUrl = getSiteUrl();
  const unsubscribeUrl = `${siteUrl}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=nudges&s=${buildUnsubscribeToken(userId, "nudges")}`;
```

Then, in the same file, find:

```ts
    <p>Don't want these emails? Turn them off any time in <a href="${siteUrl}/settings">Settings</a>.</p>
  `.trim();
```

Replace it with:

```ts
    <p style="font-size:11px;color:#888">Don't want these emails? <a href="${unsubscribeUrl}" style="color:#888">Unsubscribe</a> or manage all preferences in <a href="${siteUrl}/settings" style="color:#888">Settings</a>.</p>
  `.trim();
```

`sendProfileNudgeEmail` needs no changes, same reasoning as `sendReminderEmail`.

- [ ] **Step 4: Update the two cron routes' call sites**

In `app/api/cron/deadline-reminders/route.ts`, find:

```ts
    const delivered = await sendReminderEmail(email, { award: reminder.award, deadlineText: reminder.deadlineText, daysUntil: reminder.daysUntil, applicationStatus: reminder.applicationStatus });
```

Replace it with:

```ts
    const delivered = await sendReminderEmail(email, { userId: reminder.userId, award: reminder.award, deadlineText: reminder.deadlineText, daysUntil: reminder.daysUntil, applicationStatus: reminder.applicationStatus });
```

In `app/api/cron/profile-nudges/route.ts`, find:

```ts
    const delivered = await sendProfileNudgeEmail(email, { quickWins });
```

Replace it with:

```ts
    const delivered = await sendProfileNudgeEmail(email, { userId: row.id as string, quickWins });
```

- [ ] **Step 5: Create the unsubscribe route**

Create `app/api/unsubscribe/route.ts`:

```ts
import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../lib/supabase-admin";
import { verifyUnsubscribeToken, type UnsubscribeType } from "../../lib/unsubscribe-token";

const COLUMN_BY_TYPE: Record<UnsubscribeType, string> = {
  reminders: "deadline_reminders_enabled",
  nudges: "profile_nudge_emails_enabled",
};

function htmlResponse(message: string, status: number) {
  return new NextResponse(
    `<!doctype html><html><body style="font-family:sans-serif;max-width:480px;margin:60px auto;text-align:center;color:#222"><p>${message}</p></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const userId = url.searchParams.get("u");
  const type = url.searchParams.get("t");
  const token = url.searchParams.get("s");

  if (!userId || !token || (type !== "reminders" && type !== "nudges")) {
    return htmlResponse("This unsubscribe link is invalid.", 400);
  }
  if (!verifyUnsubscribeToken(userId, type, token)) {
    return htmlResponse("This unsubscribe link is invalid.", 400);
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return htmlResponse("QScout is not configured to process this request right now.", 503);
  }

  const { error } = await supabase.from("profiles").update({ [COLUMN_BY_TYPE[type]]: false }).eq("id", userId);
  if (error) {
    return htmlResponse("Something went wrong. Please try again, or turn this off in Settings instead.", 500);
  }

  const label = type === "reminders" ? "deadline reminder emails" : "weekly scholarship nudge emails";
  return htmlResponse(`You've been unsubscribed from QScout ${label}. You can turn this back on any time in Settings.`, 200);
}
```

- [ ] **Step 6: Run the email-builder tests to verify they pass**

Run:
```bash
npx tsx scripts/check-reminder-email.mts
npx tsx scripts/check-profile-nudge-email.mts
node scripts/check-unsubscribe-token.mts
```

Expected: `All checks passed.` for all three, zero failures.

- [ ] **Step 7: Full verification**

Run:
```bash
npm run build
npm run lint
git diff --check
```

Expected: clean build, no new lint errors, no whitespace errors.

Manual verification is limited in this environment (no production Resend/Supabase credentials to trigger a real cron send and click a real emailed link) — the build-function-level tests above are this feature's primary verification. If a real environment is available: trigger `GET /api/cron/profile-nudges` with the correct `CRON_SECRET` header, receive the resulting email, confirm the small muted "Unsubscribe" link is present and visually de-emphasized next to the "Settings" link, click it, and confirm `profile_nudge_emails_enabled` flips to `false` in the `profiles` table and the confirmation page renders. Repeat for `/api/cron/deadline-reminders` and `deadline_reminders_enabled`.

- [ ] **Step 8: Commit**

```bash
git add app/api/unsubscribe/route.ts app/lib/reminder-email.ts app/lib/profile-nudge-email.ts app/api/cron/deadline-reminders/route.ts app/api/cron/profile-nudges/route.ts scripts/check-reminder-email.mts scripts/check-profile-nudge-email.mts
git commit -m "feat: add one-click unsubscribe links to reminder and nudge emails"
```
