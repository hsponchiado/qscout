"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, LockKeyhole } from "lucide-react";
import { getSupabaseClient } from "../lib/profile";
import { MIN_PASSWORD_LENGTH } from "../lib/password";
import Logo from "../components/Logo";
import styles from "../components/AuthScreen.module.css";

// Captured when this module first loads, before the Supabase client finishes reading the
// recovery link's hash (it fetches the user first, then clears the hash from the URL).
const linkParams = typeof window === "undefined"
  ? new URLSearchParams()
  : new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`);

// Same minimum AuthScreen enforces at sign-up (Supabase's default minimum password length).

type State = "checking" | "form" | "success" | "invalid" | "error";

export default function ResetPasswordPage() {
  const [state, setState] = useState<State>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    // Supabase redirects here with ?error=…&error_code=otp_expired (or the same in the hash)
    // when the link is expired, already used, or malformed.
    if (linkParams.get("error") || linkParams.get("error_code")) { setState("invalid"); return; }
    const supabase = getSupabaseClient();
    if (!supabase) { setState("error"); return; }
    let recovery = linkParams.get("type") === "recovery";
    let cancelled = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") recovery = true;
    });
    // getSession waits for the client to finish processing the link in the URL. A session
    // without a recovery link (someone just signed in, visiting this URL) is not enough.
    supabase.auth.getSession()
      .then(({ data, error }) => { if (!cancelled) setState(error ? "invalid" : data.session && recovery ? "form" : "invalid"); })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; subscription.unsubscribe(); };
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) { setMessage(`Use at least ${MIN_PASSWORD_LENGTH} characters.`); return; }
    if (password !== confirm) { setMessage("The two passwords don’t match."); return; }
    const supabase = getSupabaseClient();
    if (!supabase) { setState("error"); return; }
    setSubmitting(true); setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    setSubmitting(false);
    if (!error) {
      // Best-effort: whoever triggered the reset may also hold an old session elsewhere.
      await supabase.auth.signOut({ scope: "others" }).catch(() => undefined);
      setState("success");
      return;
    }
    if (error.status === 401 || error.status === 403) setState("invalid");
    else setMessage(error.message || "We could not update your password. Please try again.");
  };

  return <main className={styles.page}>
    <div className="grainient" aria-hidden="true"><i/><i/><i/><i/></div>
    <section className={styles.card} aria-live="polite">
      <div className={styles.brand}><Logo /></div>
      <p className={styles.eyebrow}>BUILT FOR QUEEN’S STUDENTS</p>
      {state === "checking" && <><h1>Checking your link…</h1><p className={styles.intro}>One moment while we confirm your reset link.</p></>}
      {state === "form" && <>
        <h1>Choose a new password.</h1>
        <p className={styles.intro}>Pick a password with at least {MIN_PASSWORD_LENGTH} characters.</p>
        <form onSubmit={submit} noValidate>
          <label>New password<div className={styles.input}><LockKeyhole size={17}/><input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} autoFocus placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}/></div></label>
          <label>Confirm new password<div className={styles.input}><LockKeyhole size={17}/><input value={confirm} onChange={(e) => setConfirm(e.target.value)} type="password" autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} placeholder="Type it again"/></div></label>
          {message && <p className={styles.message} role="alert">{message}</p>}
          <button className={styles.submit} disabled={submitting}>{submitting ? "Updating…" : "Update password"} <ArrowRight size={17}/></button>
        </form>
      </>}
      {state === "success" && <>
        <CheckCircle2 className={styles.successIcon} size={34}/>
        <h1>Password updated.</h1>
        <p className={styles.intro}>You’re signed in with your new password.</p>
        <Link className={styles.submit} href="/">Continue to QScout <ArrowRight size={17}/></Link>
      </>}
      {state === "invalid" && <>
        <h1>This link has expired.</h1>
        <p className={styles.intro}>Reset links work once and expire after a while. Request a new one and use the latest email.</p>
        <Link className={styles.submit} href="/?auth=forgot">Forgot password? Get a new link <ArrowRight size={17}/></Link>
      </>}
      {state === "error" && <>
        <h1>Something went wrong.</h1>
        <p className={styles.intro}>We couldn’t check your reset link. Refresh the page, or request a new link.</p>
        <Link className={styles.submit} href="/?auth=forgot">Request a new link <ArrowRight size={17}/></Link>
      </>}
    </section>
  </main>;
}
