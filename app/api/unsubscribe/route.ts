import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../lib/supabase-admin";
import { verifyUnsubscribeToken, type UnsubscribeType } from "../../lib/unsubscribe-token";
import { COLUMN_BY_TYPE } from "../../lib/unsubscribe-columns";

const LABEL_BY_TYPE: Record<UnsubscribeType, string> = {
  reminders: "deadline reminder emails",
  nudges: "weekly scholarship nudge emails",
};

function htmlResponse(body: string, status: number) {
  return new NextResponse(
    `<!doctype html><html><body style="font-family:sans-serif;max-width:480px;margin:60px auto;text-align:center;color:#222">${body}</body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );
}

function parseRequest(request: Request): { userId: string; type: UnsubscribeType } | null {
  const url = new URL(request.url);
  const userId = url.searchParams.get("u");
  const type = url.searchParams.get("t");
  const token = url.searchParams.get("s");
  if (!userId || !token || (type !== "reminders" && type !== "nudges")) return null;
  if (!verifyUnsubscribeToken(userId, type, token)) return null;
  return { userId, type };
}

async function handle(request: Request, mutate: boolean) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return htmlResponse("<p>QScout is not configured to process this request right now.</p>", 503);

  const parsed = parseRequest(request);
  if (!parsed) return htmlResponse("<p>This unsubscribe link is invalid.</p>", 400);

  if (!mutate) {
    return htmlResponse(
      `<form method="post"><p>Unsubscribe from QScout ${LABEL_BY_TYPE[parsed.type]}?</p><button type="submit">Yes, unsubscribe me</button></form>`,
      200
    );
  }

  const { error } = await supabase.from("profiles").update({ [COLUMN_BY_TYPE[parsed.type]]: false }).eq("id", parsed.userId);
  if (error) return htmlResponse("<p>Something went wrong. Please try again, or turn this off in Settings instead.</p>", 500);

  return htmlResponse(`<p>You've been unsubscribed from QScout ${LABEL_BY_TYPE[parsed.type]}. You can turn this back on any time in Settings.</p>`, 200);
}

export async function GET(request: Request) {
  return handle(request, false);
}

export async function POST(request: Request) {
  return handle(request, true);
}
