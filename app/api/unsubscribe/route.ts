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
