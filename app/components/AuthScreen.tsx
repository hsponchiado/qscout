"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, LockKeyhole, Mail, Sparkles } from "lucide-react";
import Link from "next/link";
import { clearLocalScholarshipData, getSupabaseClient } from "../lib/profile";
import { MIN_PASSWORD_LENGTH } from "../lib/password";
import { isQueensEmail, QUEENSU_SUFFIX } from "../lib/queens-email";
import Logo from "./Logo";
import styles from "./AuthScreen.module.css";

function readableError(error: unknown, fallback: string) {
  const message = error && typeof error === "object" && "message" in error ? (error as { message?: unknown }).message : null;
  const status = error && typeof error === "object" && "status" in error ? (error as { status?: unknown }).status : null;
  if (status === 429) return "Please wait a minute before requesting another confirmation email.";
  if (status === 422) return "This email may already have an account. Try the Sign in option below.";
  return typeof message === "string" && message.trim() && message.trim() !== "{}" ? message : fallback;
}


type SendOtpResult = {
  retryAfterSeconds?: number;
  error?: { message?: string; status?: number };
  existingAccount?: boolean;
  sessionCreated?: boolean;
};

// Sign-up codes are requested through this route rather than straight from the browser,
// so the server counts the request and sends the mail together -- see the comment in
// app/api/auth/send-otp/route.ts for why that pairing matters.
async function sendOtp(mode: "signup" | "resend", email: string, password?: string): Promise<SendOtpResult> {
  try {
    const response = await fetch("/api/auth/send-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, email, password }),
    });
    const data: SendOtpResult = await response.json().catch(() => ({}));
    if (response.status === 429) {
      return { retryAfterSeconds: typeof data.retryAfterSeconds === "number" ? data.retryAfterSeconds : 60 };
    }
    return data;
  } catch {
    return { error: { message: "We could not reach QScout. Check your connection and try again." } };
  }
}

function cooldownMessage(retryAfterSeconds: number, what = "confirmation email") {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return `Please wait ${minutes <= 1 ? "a minute" : `${minutes} minutes`} before requesting another ${what}.`;
}

// Same server-side throttle-then-send pairing as sendOtp, for password-reset links.
async function sendReset(email: string): Promise<SendOtpResult & { message?: string }> {
  try {
    const response = await fetch("/api/auth/send-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 429) {
      return { retryAfterSeconds: typeof data.retryAfterSeconds === "number" ? data.retryAfterSeconds : 60 };
    }
    if (!response.ok) return { error: data.error ?? { message: "We could not send a reset link. Please try again." } };
    return data;
  } catch {
    return { error: { message: "We could not reach QScout. Check your connection and try again." } };
  }
}

type AuthScreenProps = {
  initialMode?: "sign-up" | "sign-in" | "forgot";
};

export function AuthScreen({ initialMode = "sign-up" }: AuthScreenProps = {}) {
  const [mode, setMode] = useState<"sign-up" | "sign-in">(initialMode === "sign-up" ? "sign-up" : "sign-in");
  const [step, setStep] = useState<"credentials" | "sent" | "forgot">(initialMode === "forgot" ? "forgot" : "credentials");
  const [email, setEmail] = useState("");
  const [signUpLocalPart, setSignUpLocalPart] = useState("");
  const [password, setPassword] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const configured = Boolean(getSupabaseClient());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusHeading = useRef(false);
  // Opening "Forgot password?" or going back removes the button that had focus; move focus
  // to the new step's heading so keyboard and screen-reader users land somewhere sensible.
  useEffect(() => {
    if (focusHeading.current) { focusHeading.current = false; headingRef.current?.focus(); }
  }, [step]);
  const signUpEmail = `${signUpLocalPart.trim().replace(/@.*$/, "")}${QUEENSU_SUFFIX}`;
  const activeEmail = mode === "sign-up" ? signUpEmail : email;

  const submitCredentials = async (event: FormEvent) => {
    event.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setLoading(true); setMessage("");
    if (mode === "sign-in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMessage(readableError(error, "We could not sign you in. Check your email and password."));
      setLoading(false);
      return;
    }
    if (!isQueensEmail(signUpEmail)) {
      setLoading(false);
      setMessage("Enter the first part of your Queen's email (letters, numbers, dots, hyphens or underscores).");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setLoading(false);
      setMessage(`Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`);
      return;
    }
    // Clear any existing session before starting a fresh sign-up. Without this, a leftover session
    // from earlier in the same browser (a prior account, an interrupted sign-up, etc.) can satisfy
    // app/page.tsx's own auth check and land the user on onboarding/dashboard for that unrelated,
    // already-authenticated identity -- before they've entered a code for *this* new account at all.
    await supabase.auth.signOut();
    // A brand-new account has no answers of its own, so anything device-local belongs to someone else.
    clearLocalScholarshipData();
    const result = await sendOtp("signup", signUpEmail, password);
    if (result.retryAfterSeconds !== undefined) {
      setLoading(false);
      setMessage(cooldownMessage(result.retryAfterSeconds));
      return;
    }
    setLoading(false);
    if (result.error) setMessage(readableError(result.error, "Supabase could not create the account. Check your Supabase settings or use Sign in if this email already has an account."));
    // Supabase returns a fake user object with an empty identities array (not an error) when
    // signUp() is called for an email that already has a confirmed account, to prevent email
    // enumeration. Without this check, an existing user is shown the "check your inbox" screen
    // even though no new confirmation email is sent.
    else if (result.existingAccount) setMessage("An account with this email already exists. Try the Sign in option below.");
    // Only reachable if email confirmation is turned off in the Supabase project, in which case
    // the session was created on the server -- sign in here so the browser actually gets one.
    else if (result.sessionCreated) await supabase.auth.signInWithPassword({ email: signUpEmail, password });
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
    setLoading(true); setMessage(""); setCode("");
    const result = await sendOtp("resend", signUpEmail);
    setLoading(false);
    if (result.retryAfterSeconds !== undefined) setMessage(cooldownMessage(result.retryAfterSeconds));
    else if (result.error) setMessage(readableError(result.error, "We could not resend the code. Please try again."));
    else setMessage("We sent a new code.");
  };

  const submitForgot = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true); setMessage("");
    const result = await sendReset(email);
    setLoading(false);
    if (result.retryAfterSeconds !== undefined) setMessage(cooldownMessage(result.retryAfterSeconds, "reset link"));
    else if (result.error) setMessage(readableError(result.error, "We could not send a reset link. Please try again."));
    else setMessage(result.message ?? "If an account exists for that email, we've sent a reset link.");
  };

  const changeMode = () => { setMode(mode === "sign-up" ? "sign-in" : "sign-up"); setStep("credentials"); setMessage(""); };
  const changeEmail = () => { focusHeading.current = true; setStep("credentials"); setMessage(""); setCode(""); };
  const openForgot = () => { focusHeading.current = true; setStep("forgot"); setMessage(""); };

  return <main className={styles.page}>
    <div className="grainient" aria-hidden="true"><i/><i/><i/><i/></div>
    <section className={styles.card}>
      <div className={styles.brand}><Logo /></div>
      <p className={styles.eyebrow}>BUILT FOR QUEEN’S STUDENTS</p>
      {step === "forgot" ? <><h1 ref={headingRef} tabIndex={-1}>Reset your password.</h1><p className={styles.intro}>Enter the email you signed up with. If it has an account, we’ll email you a link to choose a new password.</p></> : step === "credentials" ? <><h1 ref={headingRef} tabIndex={-1}>{mode === "sign-up" ? "Your scholarships, in one place." : "Welcome back."}</h1><p className={styles.intro}>{mode === "sign-up" ? "Create an account with your Queen’s email and a password. We’ll send a 8-digit code to your inbox." : "Sign in with your email and password to see your personal scholarship matches."}</p></> : <><CheckCircle2 className={styles.successIcon} size={34}/><h1>Enter your code.</h1><p className={styles.intro}>We sent a 8-digit code to <b>{activeEmail}</b>. Enter it below to confirm your account.</p><p className={styles.hint}>Check your spam or junk folder if you don’t see it.</p></>}
      {!configured ? <div className={styles.setup}><b>Supabase needs to be connected first.</b><p>Add your project URL and publishable key to <code>.env.local</code>, then restart the app.</p></div> : step === "forgot" ? <form onSubmit={submitForgot}>
        <label>Email address<div className={styles.input}><Mail size={17}/><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required placeholder="you@queensu.ca"/></div></label>
        {message && <p className={styles.message} role="status">{message}</p>}
        <button className={styles.submit} disabled={loading}>{loading ? "Sending…" : "Send reset link"} <ArrowRight size={17}/></button>
        <button type="button" className={styles.backLink} onClick={changeEmail}><ArrowLeft size={15}/> Back to sign in</button>
      </form> : step === "credentials" ? <form onSubmit={submitCredentials}>
        {mode === "sign-up"
          ? <label>Queen’s email address<div className={styles.input}><Mail size={17}/><input value={signUpLocalPart} onChange={(e) => setSignUpLocalPart(e.target.value.replace(/@/g, ""))} type="text" autoComplete="email" required placeholder="Enter your email"/><span className={styles.suffix}>{QUEENSU_SUFFIX}</span></div></label>
          : <label>Email address<div className={styles.input}><Mail size={17}/><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required placeholder="you@queensu.ca"/></div></label>}
        <label>Password<div className={styles.input}><LockKeyhole size={17}/><input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete={mode === "sign-up" ? "new-password" : "current-password"} required minLength={mode === "sign-up" ? MIN_PASSWORD_LENGTH : undefined} placeholder={mode === "sign-up" ? `At least ${MIN_PASSWORD_LENGTH} characters` : "Your password"}/></div></label>
        {mode === "sign-in" && <button type="button" className={styles.backLink} onClick={openForgot}>Forgot password?</button>}
        {mode === "sign-up" && <label className={styles.acknowledge}><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} required/><span>I understand this tool is unofficial and not affiliated with Queen’s University, and I agree to the <Link href="/legal#terms" target="_blank" rel="noopener noreferrer">Terms of Service</Link> and <Link href="/legal#privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.</span></label>}
        {message && <p className={styles.message}>{message}</p>}
        <button className={styles.submit} disabled={loading}>{loading ? "Please wait…" : mode === "sign-up" ? "Create account" : "Sign in"} <ArrowRight size={17}/></button>
      </form> : <form onSubmit={submitCode}>
        <label>8-digit code<div className={styles.input}><input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))} type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={8} required placeholder="00000000"/></div></label>
        {message && <p className={styles.message}>{message}</p>}
        <button className={styles.submit} disabled={verifying || code.length !== 8}>{verifying ? "Verifying…" : "Confirm"} <ArrowRight size={17}/></button>
        <div className={styles.codeActions}>
          <button type="button" onClick={changeEmail}><ArrowLeft size={15}/> Use a different email</button>
          <button type="button" onClick={resendCode} disabled={loading}>{loading ? "Sending…" : "Resend code"}</button>
        </div>
      </form>}
      {configured && step === "credentials" && <p className={styles.switch}>{mode === "sign-up" ? "Already have an account?" : "New to QScout?"} <button type="button" onClick={changeMode}>{mode === "sign-up" ? "Sign in" : "Create one"}</button></p>}
      {step === "credentials" && <p className={styles.switch}><Link href="/scholarships">Browse scholarships without an account</Link></p>}
      <p className={styles.footer}>Your profile stays private and is only used to personalize QScout.</p>
    </section>
  </main>;
}
