# Sign-up email confirmation: 6-digit code design

## Problem

Today, creating a QScout account sends Supabase's default confirmation email — generic "Confirm your email address" copy, a `noreply@mail.app.supabase.io` sender, and Supabase branding in the footer (see the screenshot that prompted this: subject "Confirm your email address," body "Follow the link below to confirm this email address and finish signing up," a "Confirm email address" link, and a "powered by Supabase" footer). It doesn't look like QScout, doesn't send from QScout's own domain, and requires leaving the app to click a link rather than confirming in-app.

QScout already has `sponch.dev` verified with Resend (used today by the deadline-reminder-emails feature) and does not yet have a password-reset flow to also worry about.

## Scope

**In scope:**

- Replacing the sign-up confirmation email's content and sender with a QScout-branded, `qscout@sponch.dev`-sent email containing a 6-digit numeric code, instead of a confirmation link.
- Replacing the "Check your inbox, click the link" screen in `AuthScreen.tsx`'s sign-up flow with a screen where the user types that 6-digit code directly into QScout to confirm their account.
- Shortening the code's expiry window from Supabase's 1-hour default to 10 minutes, appropriate for a manually-typed code.
- A "Resend code" action on the code-entry screen.

**Out of scope:**

- Any other Supabase auth email (password reset, magic-link sign-in, email-change confirmation). None of these exist in the app today; only sign-up confirmation is touched.
- Passwordless sign-in. Password-based sign-up and sign-in (`signInWithPassword`) are unchanged — the 6-digit code only confirms the email address at sign-up, exactly like the link it replaces.
- Any new database table, custom code-generation logic, or custom expiry/rate-limiting code. Supabase's `auth.signUp()` / `auth.verifyOtp()` / `auth.resend()` already generate, hash, expire, and rate-limit these codes server-side; QScout only changes how the code is delivered (email template + custom SMTP) and how it's collected (an in-app input instead of a clicked link).
- Client-side lockout after repeated wrong-code attempts. Supabase's API already rate-limits verification attempts (surfaced today via the existing 429 handling in `readableError`); duplicating that client-side would be redundant.

## Design

### External configuration (Supabase Dashboard — done after this ships, not part of the code change)

1. **Custom SMTP.** Supabase Dashboard → Project Settings → Auth → SMTP Settings. Configure Resend's SMTP relay (`smtp.resend.com`, the Resend API key as the password) with sender `qscout@sponch.dev` / sender name "QScout". This routes Supabase's sign-up confirmation email through the already-verified `sponch.dev` domain instead of Supabase's shared sender.
2. **Email template.** Supabase Dashboard → Authentication → Email Templates → "Confirm signup". Replace the default template with QScout-branded HTML that prominently displays `{{ .Token }}` (Supabase's 6-digit code placeholder) and removes `{{ .ConfirmationURL }}` entirely, since the flow becomes code-only.
3. **Code expiry.** Supabase Dashboard → Auth settings → shorten the OTP expiry from the 1-hour default to 10 minutes.

This mirrors how the deadline-reminder-emails feature's domain verification was handled: the code ships first, then these dashboard steps are walked through separately to make it live.

### `AuthScreen.tsx` changes

The existing `step` state (`"credentials" | "sent"`) is reused; `"sent"` currently renders "Check your inbox, click the link" — it becomes the code-entry screen instead.

**New state:**
- `code: string` — the 6-digit value as the user types it.
- `verifying: boolean` — loading state for code submission (parallel to the existing `loading` state used for credential submission; kept separate so a stale "Please wait…" from one action can't bleed into the other).

**Code-entry screen contents (replaces today's "sent" step UI):**
- Heading/copy: "Enter your code." / "We sent a 6-digit code to **{activeEmail}**."
- A numeric input, `maxLength={6}`, digits only, auto-focused on entering this step.
- A "Confirm" button, disabled until exactly 6 digits are entered, calling a new `submitCode` handler.
- A "Resend code" action calling a new `resendCode` handler.
- The existing "Use a different email" back button (`changeEmail`) is unchanged — it returns to the credentials step.

**`submitCode` handler:**
```ts
const submitCode = async (event: FormEvent) => {
  event.preventDefault();
  const supabase = getSupabaseClient();
  if (!supabase) return;
  setVerifying(true); setMessage("");
  const { error } = await supabase.auth.verifyOtp({ email: signUpEmail, token: code, type: "signup" });
  setVerifying(false);
  if (error) setMessage(readableError(error, "We could not verify that code. Please try again."));
  // On success, verifyOtp establishes a session. The existing onAuthStateChange
  // listener in app/page.tsx picks this up automatically — no manual navigation
  // or state update needed here, matching how signInWithPassword already works.
};
```

On failure, the code screen stays active (no reset to credentials) so the user can immediately retry or resend.

**`resendCode` handler:**
```ts
const resendCode = async () => {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  setLoading(true); setMessage("");
  const { error } = await supabase.auth.resend({ type: "signup", email: signUpEmail });
  setLoading(false);
  if (error) setMessage(readableError(error, "We could not resend the code. Please try again."));
  else setMessage("We sent a new code.");
};
```

Reuses the existing `loading` state (mutually exclusive with being on the credentials-submission step, since this only renders on the "sent" step) and the existing 429-rate-limit branch already in `readableError` ("Please wait a minute before requesting another confirmation email.").

### Error handling

- Wrong or expired code: `verifyOtp`'s error message ("Token has expired or is invalid") is already human-readable and shown as-is via `readableError`'s existing fallback behavior, with a new fallback string for this call site ("We could not verify that code. Please try again.") in case the message is ever empty.
- Too-frequent resend: existing 429 handling in `readableError` already covers this.
- Any other error (network, Supabase misconfiguration): existing generic-fallback behavior in `readableError` applies unchanged.

### What does not change

- `submitCredentials`'s sign-up branch still calls `supabase.auth.signUp({ email: signUpEmail, password, options: { emailRedirectTo: window.location.origin } })` unchanged — `emailRedirectTo` becomes unused once the template drops `{{ .ConfirmationURL }}`, but removing it isn't necessary for correctness and is left as-is to keep the diff minimal.
- The sign-in branch (`signInWithPassword`), the existing-account/`identities.length === 0` handling, and the already-has-a-session handling are all unchanged.
- `app/page.tsx`'s `onAuthStateChange` listener is unchanged — it already handles any event that produces a session, including the one `verifyOtp` will now produce.

## Testing / verification

No pure function is introduced here (this is a UI/auth-flow change against Supabase's live API), so verification is manual, per CLAUDE.md's existing convention for UI changes:

1. Sign up with a fresh `@queensu.ca` test address; confirm the code-entry screen appears instead of the old "check your inbox" screen.
2. Confirm the email arrives from `qscout@sponch.dev` with QScout-branded content and a visible 6-digit code (after the external Supabase Dashboard configuration is completed).
3. Enter the correct code; confirm the account is signed in and the app proceeds into onboarding.
4. Enter an incorrect code; confirm an inline error appears and the code screen stays active for a retry.
5. Use "Resend code"; confirm a new code arrives and the old one no longer works.
6. Trigger the resend rate limit (request repeatedly); confirm the existing 429 message appears.
7. Confirm "Use a different email" still returns to the credentials step correctly.
8. Confirm existing sign-in (`signInWithPassword`) and the "account already exists" message are both unaffected.
