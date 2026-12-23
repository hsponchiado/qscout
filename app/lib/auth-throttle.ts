// Server-only: calls the auth_throttle RPC via the service-role client. Never import
// this file from a "use client" component or any code that could end up in a browser
// bundle -- client code requests codes through /api/auth/send-otp and reset links through
// /api/auth/send-reset instead.
import { getSupabaseAdminClient } from "./supabase-admin";

export const OTP_EMAIL_LIMIT = 5;
export const OTP_IP_LIMIT = 20;
export const OTP_WINDOW_SECONDS = 3600;
export const CHAT_USER_LIMIT = 30;
export const CHAT_WINDOW_SECONDS = 3600;

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function emailThrottleIdentifier(email: string) {
  return `email-otp:${normalizeEmail(email)}`;
}

export function ipThrottleIdentifier(ip: string) {
  return `email-otp-ip:${ip}`;
}

// Password-reset requests get their own namespace so they never spend sign-up budget.
export function resetEmailThrottleIdentifier(email: string) {
  return `email-reset:${normalizeEmail(email)}`;
}

export function resetIpThrottleIdentifier(ip: string) {
  return `email-reset-ip:${ip}`;
}

// Keyed by account id, not IP: chat is signed-in only, and many students share campus IPs.
export function chatThrottleIdentifier(userId: string) {
  return `chat:${userId}`;
}

export type ThrottleResult = { allowed: boolean; retryAfterSeconds: number };

// Fails open (allowed: true) whenever the throttle check itself can't run -- Supabase
// admin client not configured, or the RPC call errors. This is a secondary
// defense-in-depth measure on top of Supabase's own per-identifier cooldown; a hiccup
// in it should never block a legitimate signup/resend or chat message.
export async function checkThrottle(identifier: string, limit: number, windowSeconds: number): Promise<ThrottleResult> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return { allowed: true, retryAfterSeconds: 0 };

  const { data, error } = await supabase.rpc("check_auth_throttle", {
    p_identifier: identifier,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error || !Array.isArray(data) || data.length === 0) {
    console.error("[auth-throttle] RPC failed, failing open:", error);
    return { allowed: true, retryAfterSeconds: 0 };
  }
  const row = data[0] as { allowed: boolean; retry_after_seconds: number };
  return { allowed: row.allowed, retryAfterSeconds: row.retry_after_seconds };
}
