import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSiteUrl } from "../../../lib/site-url";
import { MIN_PASSWORD_LENGTH } from "../../../lib/password";
import { isQueensEmail } from "../../../lib/queens-email";
import {
  checkThrottle,
  emailThrottleIdentifier,
  ipThrottleIdentifier,
  OTP_EMAIL_LIMIT,
  OTP_IP_LIMIT,
  OTP_WINDOW_SECONDS,
} from "../../../lib/auth-throttle";

// The throttle counter and the actual email send have to live in the same place. An
// earlier design exposed a check-only endpoint that incremented the per-email counter
// without sending anything, so anyone could spend an arbitrary address's hourly budget
// with a few unauthenticated POSTs and lock that address out of signing up. Spending
// budget now requires actually sending mail to it -- which is the thing the cap bounds.
//
// ponytail: every send now leaves one server IP, so Supabase's own per-IP signup limit
// applies app-wide instead of per student. The per-IP cap below keeps one caller from
// eating it; turn on Supabase's built-in CAPTCHA if a distributed attacker ever makes
// that a real problem.
export async function POST(request: Request) {
  let body: { email?: string; password?: string; mode?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: { message: "Invalid request body." } }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const mode = body.mode === "resend" ? "resend" : "signup";
  if (!email || (mode === "signup" && !password)) {
    return NextResponse.json({ error: { message: "Missing email or password." } }, { status: 400 });
  }
  // Checked here too (before any throttle budget is spent), not only in the form.
  if (!isQueensEmail(email)) {
    return NextResponse.json({ error: { message: "Use your Queen's email address (ending in @queensu.ca)." } }, { status: 400 });
  }
  if (mode === "signup" && password.length < MIN_PASSWORD_LENGTH) {
    return NextResponse.json({ error: { message: `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.` } }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    console.error("[send-otp] Supabase URL or anon key is not configured");
    return NextResponse.json({ error: { message: "Sign-up is not configured." } }, { status: 500 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const [emailResult, ipResult] = await Promise.all([
    checkThrottle(emailThrottleIdentifier(email), OTP_EMAIL_LIMIT, OTP_WINDOW_SECONDS),
    checkThrottle(ipThrottleIdentifier(ip), OTP_IP_LIMIT, OTP_WINDOW_SECONDS),
  ]);
  if (!emailResult.allowed || !ipResult.allowed) {
    const retryAfterSeconds = Math.max(emailResult.retryAfterSeconds, ipResult.retryAfterSeconds);
    return NextResponse.json({ retryAfterSeconds }, { status: 429 });
  }

  const supabase = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const { data, error } =
    mode === "resend"
      ? await supabase.auth.resend({ type: "signup", email })
      : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: getSiteUrl() } });

  if (error) {
    const status = typeof error.status === "number" && error.status >= 400 ? error.status : 502;
    return NextResponse.json({ error: { message: error.message, status: error.status } }, { status });
  }

  // Same disclosure the client already made from signUp()'s own response: Supabase
  // returns a user with an empty identities array (not an error) for an email that
  // already has a confirmed account.
  return NextResponse.json({
    sent: true,
    existingAccount: data.user?.identities?.length === 0,
    sessionCreated: Boolean(data.session),
  });
}
