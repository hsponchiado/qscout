import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../../lib/supabase-admin";
import { findQualifyingReminders, type SavedReminderRow } from "../../../lib/deadline-reminders";
import { sendReminderEmail } from "../../../lib/reminder-email";
import { getSiteUrl } from "../../../lib/site-url";
import type { CatalogueAward } from "../../../lib/catalogue-matching";
import type { ApplicationStatus } from "../../../lib/saved-scholarships";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[deadline-reminders] Supabase admin client is not configured (missing env vars)");
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  const { data: savedRows, error: queryError } = await supabase
    .from("saved_scholarships")
    .select("id, user_id, award_id, application_status, profiles!inner(deadline_reminders_enabled)")
    .eq("award_kind", "catalogue")
    .is("reminder_sent_at", null)
    .eq("profiles.deadline_reminders_enabled", true);

  if (queryError || !savedRows) {
    console.error("[deadline-reminders] Failed to query saved_scholarships:", queryError);
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  const siteUrl = getSiteUrl();
  let catalogueData: { scholarships: CatalogueAward[] };
  try {
    const catalogueResponse = await fetch(`${siteUrl}/api/scholarships`);
    if (!catalogueResponse.ok) {
      console.error(`[deadline-reminders] Failed to fetch /api/scholarships: ${catalogueResponse.status}`);
      return NextResponse.json({ checked: 0, sent: 0 });
    }
    catalogueData = await catalogueResponse.json();
  } catch (fetchError) {
    console.error("[deadline-reminders] Failed to fetch/parse /api/scholarships:", fetchError);
    return NextResponse.json({ checked: 0, sent: 0 });
  }
  const catalogue = new Map(catalogueData.scholarships.map((award) => [award.id, award]));

  const rows: SavedReminderRow[] = savedRows.map((row) => ({ userId: row.user_id as string, awardId: row.award_id as string, applicationStatus: (row.application_status ?? "not-started") as ApplicationStatus }));
  const qualifying = findQualifyingReminders(rows, catalogue);

  let sent = 0;
  for (const reminder of qualifying) {
    const { data: userData, error: userError } = await supabase.auth.admin.getUserById(reminder.userId);
    const email = userData?.user?.email;
    if (userError || !email) {
      console.error(`[deadline-reminders] Could not resolve email for user ${reminder.userId}:`, userError);
      continue;
    }

    const delivered = await sendReminderEmail(email, { userId: reminder.userId, award: reminder.award, deadlineText: reminder.deadlineText, daysUntil: reminder.daysUntil, applicationStatus: reminder.applicationStatus });
    if (!delivered) {
      console.error(`[deadline-reminders] Resend send failed for award ${reminder.award.id}, user ${reminder.userId}`);
      continue;
    }

    const matchingRow = savedRows.find((row) => row.user_id === reminder.userId && row.award_id === reminder.award.id);
    if (matchingRow) {
      const { error: updateError } = await supabase.from("saved_scholarships").update({ reminder_sent_at: new Date().toISOString() }).eq("id", matchingRow.id as string);
      if (updateError) {
        console.error(`[deadline-reminders] Failed to mark reminder_sent_at for award ${reminder.award.id}, user ${reminder.userId}:`, updateError);
      }
    }
    sent++;
  }

  return NextResponse.json({ checked: qualifying.length, sent });
}
