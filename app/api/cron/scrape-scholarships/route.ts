import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../../lib/supabase-admin";
import { scrapeAllSources, type TaggedAward } from "../../../lib/scholarship-scraper";
import { computeDeactivationIds, type ExistingScholarshipRow } from "../../../lib/scholarship-sync";

function toScholarshipRow(award: TaggedAward) {
  return {
    id: award.id,
    section: award.section,
    title: award.title,
    details: award.details,
    source_url: award.sourceUrl,
    source_label: award.sourceLabel,
    application_required: award.applicationRequired,
    audience: award.audience ?? null,
    is_active: true,
    updated_at: new Date().toISOString(),
    // first_seen_at intentionally omitted: the column default (now()) applies
    // on insert, and omitting it from the upsert payload means an existing
    // row's first_seen_at is left untouched on conflict.
  };
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[scrape-scholarships] Supabase admin client is not configured (missing env vars)");
    return NextResponse.json({ upserted: 0, deactivated: 0, failedUrls: [] });
  }

  const { succeeded, succeededUrls, failedUrls } = await scrapeAllSources();

  if (succeeded.length === 0) {
    console.error("[scrape-scholarships] every source failed:", failedUrls);
    return NextResponse.json({ upserted: 0, deactivated: 0, failedUrls });
  }

  const rows = succeeded.map(toScholarshipRow);
  const { error: upsertError } = await supabase.from("scholarships").upsert(rows, { onConflict: "id" });
  if (upsertError) {
    console.error("[scrape-scholarships] upsert failed:", upsertError);
    return NextResponse.json({ upserted: 0, deactivated: 0, failedUrls }, { status: 500 });
  }

  const { data: existingRows, error: selectError } = await supabase
    .from("scholarships")
    .select("id, source_url, is_active");
  if (selectError || !existingRows) {
    console.error("[scrape-scholarships] failed to read existing rows for deactivation:", selectError);
    return NextResponse.json({ upserted: rows.length, deactivated: 0, failedUrls });
  }

  const existing: ExistingScholarshipRow[] = existingRows.map((row) => ({
    id: row.id as string,
    sourceUrl: row.source_url as string,
    isActive: row.is_active as boolean,
  }));
  const scrapedIds = new Set(succeeded.map((award) => award.id));
  const deactivateIds = computeDeactivationIds(existing, succeededUrls, scrapedIds);

  if (deactivateIds.length > 0) {
    const { error: deactivateError } = await supabase
      .from("scholarships")
      .update({ is_active: false })
      .in("id", deactivateIds);
    if (deactivateError) {
      console.error("[scrape-scholarships] deactivation failed:", deactivateError);
      return NextResponse.json({ upserted: rows.length, deactivated: 0, failedUrls }, { status: 500 });
    }
  }

  return NextResponse.json({ upserted: rows.length, deactivated: deactivateIds.length, failedUrls });
}
