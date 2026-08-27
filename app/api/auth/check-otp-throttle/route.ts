import { NextResponse } from "next/server";
import {
  checkThrottle,
  emailThrottleIdentifier,
  ipThrottleIdentifier,
  OTP_EMAIL_LIMIT,
  OTP_IP_LIMIT,
  OTP_WINDOW_SECONDS,
} from "../../../lib/auth-throttle";

// Called by AuthScreen before every signUp() and resend() call. Supabase's own
// per-identifier cooldown between OTP requests doesn't fully cover mail-bombing once
// custom SMTP is in use (see CLAUDE.md's Authentication section), so this adds an
// app-level cap on top: per-email and per-IP, both checked so neither one alone can be
// bypassed by rotating the other.
export async function POST(request: Request) {
  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email : "";
  if (!email) return NextResponse.json({ error: "Missing email." }, { status: 400 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  const [emailResult, ipResult] = await Promise.all([
    checkThrottle(emailThrottleIdentifier(email), OTP_EMAIL_LIMIT, OTP_WINDOW_SECONDS),
    checkThrottle(ipThrottleIdentifier(ip), OTP_IP_LIMIT, OTP_WINDOW_SECONDS),
  ]);

  if (!emailResult.allowed || !ipResult.allowed) {
    const retryAfterSeconds = Math.max(emailResult.retryAfterSeconds, ipResult.retryAfterSeconds);
    return NextResponse.json({ allowed: false, retryAfterSeconds }, { status: 429 });
  }
  return NextResponse.json({ allowed: true });
}
