# One-click, no-login unsubscribe link for QScout's periodic emails

## Problem

QScout sends two kinds of periodic emails — deadline reminders and the weekly quick-wins nudge — both governed by Canada's Anti-Spam Law (CASL). CASL requires a low-friction unsubscribe mechanism that doesn't demand extra steps like signing in, and that takes effect promptly. Today, both emails only say "Turn them off any time in Settings," which requires the recipient to sign in and navigate to a form — not a compliant one-click mechanism.

## Scope

**In scope:**
- A stateless, signed unsubscribe link embedded in both email types, verified server-side with no login required.
- Per-type unsubscribe: a link in a deadline-reminder email turns off only `deadline_reminders_enabled`; a link in a nudge email turns off only `profile_nudge_emails_enabled` — matching the two settings that already exist independently.
- A minimal confirmation page at the unsubscribe endpoint.
- The link is styled small and muted in the email footer — functional but not visually prominent, per explicit instruction — while the existing "Settings" link remains for full preference management.

**Out of scope:**
- Any new database column, migration, or new secret/env var — the design reuses `SUPABASE_SERVICE_ROLE_KEY` (already available server-side) as HMAC key material.
- Token expiry or revocation beyond what naturally happens if the service-role key is ever rotated (an accepted, documented edge case — see Edge Cases).
- Combining both email types into a single unsubscribe action (explicitly decided against — see clarifying question).
- Fixing the pre-existing extensionless-import issue in `app/lib/site-url.ts` that already forces `scripts/check-reminder-email.mts`/`check-profile-nudge-email.mts` to run via `npx tsx` instead of plain `node` — unrelated, not touched by this change.

## Design

### Token module

New file `app/lib/unsubscribe-token.ts`, pure functions using Node's built-in `crypto` (no new dependency):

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

`verifyUnsubscribeToken` guards the length check before `timingSafeEqual`, since that function throws on mismatched buffer lengths rather than returning `false`.

### Unsubscribe endpoint

New file `app/api/unsubscribe/route.ts`. `GET` handler reading `u` (user id), `t` (`"reminders"` or `"nudges"`), and `s` (token) from the query string. Verifies the token, flips the matching `profiles` column to `false` via the existing `getSupabaseAdminClient()`, and returns a minimal standalone HTML confirmation — no shared layout/branding, since this is a one-shot landing page reached from an email link, not a navigated destination:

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

### Email integration

Both email-building modules gain a `userId` field on their existing input types (the two cron routes already have the relevant user id in hand where they call these functions — `reminder.userId` in `app/api/cron/deadline-reminders/route.ts`, `row.id` in `app/api/cron/profile-nudges/route.ts` — so this is a one-line addition at each call site, not a new lookup).

`app/lib/reminder-email.ts`:
```ts
export type ReminderEmailInput = { userId: string; award: CatalogueAward; deadlineText: string; daysUntil: number; applicationStatus?: ApplicationStatus };
```
Inside `buildReminderEmail`, destructure `userId` and build:
```ts
const unsubscribeUrl = `${siteUrl}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=reminders&s=${buildUnsubscribeToken(userId, "reminders")}`;
```
Replace the existing footer line:
```html
<p>Don't want these emails? Turn them off any time in <a href="${siteUrl}/settings">Settings</a>.</p>
```
with:
```html
<p style="font-size:11px;color:#888">Don't want these emails? <a href="${unsubscribeUrl}" style="color:#888">Unsubscribe</a> or manage all preferences in <a href="${siteUrl}/settings" style="color:#888">Settings</a>.</p>
```

`app/lib/profile-nudge-email.ts` gets the identical treatment: `userId` added to `ProfileNudgeEmailInput`, an `unsubscribeUrl` built with `type: "nudges"`, and the same footer replacement.

### Call site updates

`app/api/cron/deadline-reminders/route.ts`: the existing call
```ts
const delivered = await sendReminderEmail(email, { award: reminder.award, deadlineText: reminder.deadlineText, daysUntil: reminder.daysUntil, applicationStatus: reminder.applicationStatus });
```
gains `userId: reminder.userId`.

`app/api/cron/profile-nudges/route.ts`: the existing call
```ts
const delivered = await sendProfileNudgeEmail(email, { quickWins });
```
gains `userId: row.id as string`.

## Edge cases

- **Service-role key rotation**: since the token is derived from `SUPABASE_SERVICE_ROLE_KEY`, rotating that key invalidates every unsubscribe link already sent in past emails. Accepted: this is a rare, deliberate operational event, and a recipient who hits an "invalid link" page still has the Settings link as a fallback, printed in the same email.
- **Re-clicking an already-used link**: idempotent — setting an already-`false` column to `false` again is a no-op that still returns the same success confirmation.
- **Unknown or tampered `type`/`token`/missing `userId`**: rejected with a generic "invalid link" message (400), no information disclosed about why.
- **Supabase admin client unavailable** (missing env vars in a given environment): returns a 503 rather than crashing.

## Testing / verification

New `scripts/check-unsubscribe-token.mts` (run via `node`, since `unsubscribe-token.ts` has no extensionless imports): sets a dummy `process.env.SUPABASE_SERVICE_ROLE_KEY` at the top (required for `buildUnsubscribeToken`/`verifyUnsubscribeToken` to run standalone outside a real deployment), then asserts: a token built for a given user+type verifies successfully for that exact user+type; the same token fails verification against a different user id; the same token fails verification against the other type; and an arbitrary garbage string fails verification.

`scripts/check-reminder-email.mts` and `scripts/check-profile-nudge-email.mts` (both already exist, both already run via `npx tsx` due to the pre-existing extensionless-import issue in `site-url.ts`) need every existing test input literal updated to include a `userId` field (e.g. `userId: "test-user-id"`), plus new assertions that the built HTML contains a working, correctly-typed unsubscribe link (e.g. `result.html.includes("/api/unsubscribe?u=test-user-id&t=reminders&s=")` for the reminder email, `t=nudges` for the nudge email).

Standard verification also applies: `npm run build`, `npm run lint`, `git diff --check`. Manual verification of the actual cron-triggered send path is out of reach in this environment (no production Resend/Supabase credentials to trigger a real send and click a real link) — the build-function-level tests above are this feature's real verification, matching how the two email-builder files are already tested today.
