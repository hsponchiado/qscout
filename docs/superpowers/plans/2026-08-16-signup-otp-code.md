# Sign-up OTP Code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the sign-up flow's "check your inbox, click the link" screen with an in-app 6-digit code entry screen, using Supabase's built-in OTP verification instead of the default magic-link confirmation.

**Architecture:** A single-file change to `app/components/AuthScreen.tsx`. The existing `step` state (`"credentials" | "sent"`) is reused — the `"sent"` step's rendered content changes from a static "click the link" message to a code-entry form. Two new handlers, `submitCode` (calls `supabase.auth.verifyOtp({ email, token, type: "signup" })`) and `resendCode` (calls `supabase.auth.resend({ type: "signup", email })`), are added alongside the existing `submitCredentials`. No new files, no new database table — Supabase already generates, hashes, expires, and rate-limits the code server-side.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, `@supabase/supabase-js` (already a dependency — `verifyOtp` and `resend` are existing methods on `supabase.auth`, no new package). CSS classes `.codeActions` and `.input input[maxlength]` already exist in `AuthScreen.module.css`, unused today — this plan is their first consumer, so no CSS changes are needed.

## Global Constraints

- Scope is sign-up confirmation only. Do not touch `signInWithPassword`, the existing-account (`identities.length === 0`) branch, or the has-session branch — spec, "Scope".
- No new database table, no custom code-generation/expiry/rate-limiting logic. Supabase's `auth.signUp()` / `auth.verifyOtp()` / `auth.resend()` already own all of that server-side — spec, "Scope" / "Design".
- No client-side lockout after repeated wrong-code attempts — Supabase's API already rate-limits this — spec, "Scope".
- `submitCredentials`'s sign-up call keeps `emailRedirectTo: window.location.origin` unchanged even though it becomes unused once the email template drops the link — removing it is out of scope, left as-is to keep the diff minimal — spec, "What does not change".
- `app/page.tsx`'s `onAuthStateChange` listener is not modified — it already handles any event that produces a session, including the one `verifyOtp` will now produce — spec, "What does not change".
- The spec's "External configuration" section (Supabase Dashboard SMTP settings, email template HTML, OTP expiry) is explicitly **not** part of this plan — it is done interactively after this code ships, not as an implementation task.

---

### Task 1: Replace the "sent" step with a 6-digit code confirmation screen

**Files:**
- Modify: `app/components/AuthScreen.tsx`

**Interfaces:**
- Consumes: `getSupabaseClient` from `../lib/profile` (already imported), the existing `readableError(error, fallback)` helper (already defined in this file), the existing `signUpEmail`, `activeEmail`, `message`/`setMessage`, and `loading`/`setLoading` state (all already defined in this file).
- Produces: two new handlers other code in this file's JSX will call — `submitCode: (event: FormEvent) => Promise<void>` and `resendCode: () => Promise<void>`. Two new state variables — `code: string` and `verifying: boolean`. Nothing outside this file consumes any of these; `app/page.tsx` is untouched.

- [ ] **Step 1: Add `code` and `verifying` state**

In `app/components/AuthScreen.tsx`, find this line:

```tsx
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
```

Change it to:

```tsx
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
```

- [ ] **Step 2: Add the `submitCode` and `resendCode` handlers**

Find this block (the end of `submitCredentials`, followed by `changeMode`/`changeEmail`):

```tsx
    else if (data.user?.identities?.length === 0) setMessage("An account with this email already exists. Try the Sign in option below.");
    else if (data.session) setMessage("Your account is ready.");
    else { setStep("sent"); setMessage(""); }
  };

  const changeMode = () => { setMode(mode === "sign-up" ? "sign-in" : "sign-up"); setStep("credentials"); setMessage(""); };
  const changeEmail = () => { setStep("credentials"); setMessage(""); };
```

Change it to:

```tsx
    else if (data.user?.identities?.length === 0) setMessage("An account with this email already exists. Try the Sign in option below.");
    else if (data.session) setMessage("Your account is ready.");
    else { setStep("sent"); setMessage(""); }
  };

  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setVerifying(true); setMessage("");
    const { error } = await supabase.auth.verifyOtp({ email: signUpEmail, token: code, type: "signup" });
    setVerifying(false);
    if (error) setMessage(readableError(error, "We could not verify that code. Please try again."));
    // On success, verifyOtp establishes a session. The existing onAuthStateChange
    // listener in app/page.tsx picks this up automatically, the same way
    // signInWithPassword's session already does — no manual navigation here.
  };

  const resendCode = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setLoading(true); setMessage("");
    const { error } = await supabase.auth.resend({ type: "signup", email: signUpEmail });
    setLoading(false);
    if (error) setMessage(readableError(error, "We could not resend the code. Please try again."));
    else setMessage("We sent a new code.");
  };

  const changeMode = () => { setMode(mode === "sign-up" ? "sign-in" : "sign-up"); setStep("credentials"); setMessage(""); };
  const changeEmail = () => { setStep("credentials"); setMessage(""); };
```

- [ ] **Step 3: Update the sign-up intro copy and the "sent" step heading/intro**

Find this line:

```tsx
      {step === "credentials" ? <><h1>{mode === "sign-up" ? "Your scholarships, in one place." : "Welcome back."}</h1><p className={styles.intro}>{mode === "sign-up" ? "Create an account with your Queen’s email and a password. We’ll send a confirmation link to your inbox." : "Sign in with your email and password to see your personal scholarship matches."}</p></> : <><CheckCircle2 className={styles.successIcon} size={34}/><h1>Check your inbox.</h1><p className={styles.intro}>We sent a confirmation link to <b>{activeEmail}</b>. Click it to activate your account and return to QScout.</p><p className={styles.hint}>Check your spam or junk folder if you don’t see it.</p></>}
```

Change it to:

```tsx
      {step === "credentials" ? <><h1>{mode === "sign-up" ? "Your scholarships, in one place." : "Welcome back."}</h1><p className={styles.intro}>{mode === "sign-up" ? "Create an account with your Queen’s email and a password. We’ll send a 6-digit code to your inbox." : "Sign in with your email and password to see your personal scholarship matches."}</p></> : <><CheckCircle2 className={styles.successIcon} size={34}/><h1>Enter your code.</h1><p className={styles.intro}>We sent a 6-digit code to <b>{activeEmail}</b>. Enter it below to confirm your account.</p><p className={styles.hint}>Check your spam or junk folder if you don’t see it.</p></>}
```

(Only the sign-up intro sentence and the two "sent"-step strings changed; the sign-in intro and the hint text are unchanged.)

- [ ] **Step 4: Replace the "sent" step's rendered content with the code-entry form**

Find this line:

```tsx
      {!configured ? <div className={styles.setup}><b>Supabase needs to be connected first.</b><p>Add your project URL and publishable key to <code>.env.local</code>, then restart the app.</p></div> : step === "credentials" ? <form onSubmit={submitCredentials}>
        {mode === "sign-up"
          ? <label>Queen’s email address<div className={styles.input}><Mail size={17}/><input value={signUpLocalPart} onChange={(e) => setSignUpLocalPart(e.target.value)} type="text" autoComplete="email" required placeholder="Enter your email"/><span className={styles.suffix}>{QUEENSU_SUFFIX}</span></div></label>
          : <label>Email address<div className={styles.input}><Mail size={17}/><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required placeholder="you@queensu.ca"/></div></label>}
        <label>Password<div className={styles.input}><LockKeyhole size={17}/><input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete={mode === "sign-up" ? "new-password" : "current-password"} required minLength={6} placeholder="At least 6 characters"/></div></label>
        {mode === "sign-up" && <label className={styles.acknowledge}><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} required/><span>I understand this tool is unofficial and not affiliated with Queen’s University.</span></label>}
        {message && <p className={styles.message}>{message}</p>}
        <button className={styles.submit} disabled={loading}>{loading ? "Please wait…" : mode === "sign-up" ? "Create account" : "Sign in"} <ArrowRight size={17}/></button>
      </form> : <button className={styles.secondary} type="button" onClick={changeEmail}><ArrowLeft size={15}/> Use a different email</button>}
```

Change the final branch (everything after the credentials `</form>`) so the whole block reads:

```tsx
      {!configured ? <div className={styles.setup}><b>Supabase needs to be connected first.</b><p>Add your project URL and publishable key to <code>.env.local</code>, then restart the app.</p></div> : step === "credentials" ? <form onSubmit={submitCredentials}>
        {mode === "sign-up"
          ? <label>Queen’s email address<div className={styles.input}><Mail size={17}/><input value={signUpLocalPart} onChange={(e) => setSignUpLocalPart(e.target.value)} type="text" autoComplete="email" required placeholder="Enter your email"/><span className={styles.suffix}>{QUEENSU_SUFFIX}</span></div></label>
          : <label>Email address<div className={styles.input}><Mail size={17}/><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required placeholder="you@queensu.ca"/></div></label>}
        <label>Password<div className={styles.input}><LockKeyhole size={17}/><input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete={mode === "sign-up" ? "new-password" : "current-password"} required minLength={6} placeholder="At least 6 characters"/></div></label>
        {mode === "sign-up" && <label className={styles.acknowledge}><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} required/><span>I understand this tool is unofficial and not affiliated with Queen’s University.</span></label>}
        {message && <p className={styles.message}>{message}</p>}
        <button className={styles.submit} disabled={loading}>{loading ? "Please wait…" : mode === "sign-up" ? "Create account" : "Sign in"} <ArrowRight size={17}/></button>
      </form> : <form onSubmit={submitCode}>
        <label>6-digit code<div className={styles.input}><input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} required placeholder="000000"/></div></label>
        {message && <p className={styles.message}>{message}</p>}
        <button className={styles.submit} disabled={verifying || code.length !== 6}>{verifying ? "Verifying…" : "Confirm"} <ArrowRight size={17}/></button>
        <div className={styles.codeActions}>
          <button type="button" onClick={changeEmail}><ArrowLeft size={15}/> Use a different email</button>
          <button type="button" onClick={resendCode} disabled={loading}>{loading ? "Sending…" : "Resend code"}</button>
        </div>
      </form>}
```

Note what changed: the old single `<button className={styles.secondary} ...>Use a different email</button>` fallback is now a full `<form onSubmit={submitCode}>` containing the code input, the Confirm submit button (styled with the same `.submit` class as the credentials form), and a `.codeActions` row holding both "Use a different email" (unchanged behavior — still calls `changeEmail`) and the new "Resend code" button. `.codeActions` and the `input[maxlength]` selector already exist in `AuthScreen.module.css` — no CSS changes are needed.

- [ ] **Step 5: Type-check**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found`. This mainly guards against a typo in the new JSX or a mismatched handler signature — `verifyOtp`'s `type: "signup"` and `resend`'s `type: "signup"` are existing `@supabase/supabase-js` union-typed string literals, so a typo there would surface here.

- [ ] **Step 6: Build**

Run: `npm run build`
Expected: build succeeds with no new errors or warnings beyond the pre-existing ones already present on `main` (e.g. the unrelated `Sparkles` unused-import warning in this same file, which predates this task and is not part of its scope).

- [ ] **Step 7: Manually verify the full flow**

With `npm run dev` running, and Supabase's real OTP behavior in effect (this works against the live Supabase project even before the "External configuration" dashboard steps — Supabase already sends a real email containing a 6-digit code today, it's just embedded in the default link-style template until the template is edited separately):

1. Sign up with a fresh test `@queensu.ca` address. Confirm the screen now shows "Enter your code." with a 6-digit input, a "Confirm" button, and "Use a different email" / "Resend code" — not the old "Check your inbox, click the link" screen.
2. Confirm "Confirm" stays disabled until exactly 6 digits are typed, and that non-digit characters typed into the field are silently dropped.
3. Open the confirmation email (still Supabase's default template at this point, pre-dashboard-config) and find the 6-digit code inside the link/token. Type it into the code field and press Confirm. Confirm the app signs in and proceeds into onboarding (matching today's already-working behavior for any other session-producing sign-in).
4. Sign up again with a different fresh test address, then deliberately type an incorrect 6-digit code and press Confirm. Confirm an inline error message appears and the code screen stays active (does not reset to the credentials step).
5. On that same failed attempt, click "Resend code". Confirm a new email arrives and the message updates to "We sent a new code."
6. Click "Resend code" several times in quick succession. Confirm the existing rate-limit message ("Please wait a minute before requesting another confirmation email.") appears, matching the pre-existing 429 handling in `readableError`.
7. Click "Use a different email" from the code screen. Confirm it returns to the credentials step with fields cleared, matching today's `changeEmail` behavior.
8. Confirm existing sign-in (`signInWithPassword`) with an already-confirmed account still works unchanged, and that signing up again with an email that already has a confirmed account still shows "An account with this email already exists. Try the Sign in option below." instead of the code screen.

- [ ] **Step 8: Commit**

```bash
git add app/components/AuthScreen.tsx
git commit -m "Replace sign-up magic-link confirmation with a 6-digit code"
```

---

## Verification

1. `npx tsc --noEmit -p .` and `npm run build` — both checked in Task 1, Steps 5–6.
2. The eight manual checks in Task 1, Step 7 — this is a UI/auth-flow change with no pure function to unit test (verification, expiry, and rate-limiting all live in Supabase itself), so manually driving the real sign-up flow against the live Supabase project is the actual correctness check, per CLAUDE.md's rule not to claim a UI change works solely because TypeScript compiles.
3. Confirm `git diff --check` is clean before committing.
4. This plan does not include the spec's "External configuration" section (Custom SMTP, email template HTML, OTP expiry) — those are separate, interactive Supabase Dashboard steps done after this code ships, guided step by step, the same way the deadline-reminder-emails domain setup was.
