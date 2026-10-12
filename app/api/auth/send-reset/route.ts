import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSiteUrl } from "../../../lib/site-url";
import {
  checkThrottle,
  OTP_EMAIL_LIMIT,
  OTP_IP_LIMIT,
  OTP_WINDOW_SECONDS,
  resetEmailThrottleIdentifier,
  resetIpThrottleIdentifier,
} from "../../../lib/auth-throttle";

// The reset link must point at an allow-listed Redirect URL. getSiteUrl()'s VERCEL_URL
// fallback is the per-deployment hostname, which isn't allow-listed (Supabase would then
// send the student to the Site URL and they'd never see the form), so prefer the stable
// production domain here. Not changed in getSiteUrl() itself: cron/chat rely on it.
function resetOrigin() {
  const origin = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : getSiteUrl());
  return origin.replace(/\/+$/, "");
}

const SENT_MESSAGE = "If an account exists for that email, we've sent a reset link.";

// Same throttle-then-send pairing as /api/auth/send-otp (see the comment there), with its
// own counter namespace so password resets never eat a student's sign-up budget. The
// response is identical whether or not the account exists, so this can't be used to
// probe which emails have accounts.
export async function POST(request: Request) {
  let body: { email?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: { message: "Invalid request body." } }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: { message: "Enter a valid email address." } }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    console.error("[send-reset] Supabase URL or anon key is not configured");
    return NextResponse.json({ error: { message: "Password reset is not configured." } }, { status: 500 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const [emailResult, ipResult] = await Promise.all([
    checkThrottle(resetEmailThrottleIdentifier(email), OTP_EMAIL_LIMIT, OTP_WINDOW_SECONDS),
    checkThrottle(resetIpThrottleIdentifier(ip), OTP_IP_LIMIT, OTP_WINDOW_SECONDS),
  ]);
  if (!emailResult.allowed || !ipResult.allowed) {
    const retryAfterSeconds = Math.max(emailResult.retryAfterSeconds, ipResult.retryAfterSeconds);
    return NextResponse.json({ retryAfterSeconds }, { status: 429 });
  }

  // Default (implicit) flow on purpose: a PKCE flow would store the code verifier in this
  // short-lived server client, and the browser opening the link could never exchange it.
  const supabase = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${resetOrigin()}/reset-password` });
  // Logged, never surfaced: an error here can depend on whether the account exists.
  if (error) console.error("[send-reset] resetPasswordForEmail failed:", error.message);

  return NextResponse.json({ sent: true, message: SENT_MESSAGE });
}
