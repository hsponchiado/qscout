import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../../lib/supabase-admin";
import { scrapeAllSources, type TaggedAward } from "../../../lib/scholarship-scraper";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeDeactivationIds, type ExistingScholarshipRow } from "../../../lib/scholarship-sync";
import { embedTexts, embeddingText, textHash } from "../../../lib/rag";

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

// Gemini free tier allows 100 embed items per minute, so embed in chunks of 100.
const EMBED_CHUNK = 100;

// Embeds active awards whose text changed since their last embedding (or that
// have none). Never throws: an embedding failure must not fail the scrape.
async function embedChangedRows(supabase: SupabaseClient): Promise<{ embedded: number; embedFailed: number }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("[scrape-scholarships] GEMINI_API_KEY is not set; skipping embeddings");
    return { embedded: 0, embedFailed: 0 };
  }

  const { data, error } = await supabase
    .from("scholarships")
    .select("id, section, title, details, audience, embedded_text_hash")
    .eq("is_active", true);
  if (error || !data) {
    console.error("[scrape-scholarships] failed to read rows for embedding:", error);
    return { embedded: 0, embedFailed: 0 };
  }

  const pending = data
    .map((row) => {
      const text = embeddingText(row as { title: string; section: string; audience: string | null; details: string });
      return { id: row.id as string, text, hash: textHash(text), previousHash: row.embedded_text_hash as string | null };
    })
    .filter((row) => row.hash !== row.previousHash);
  if (pending.length === 0) return { embedded: 0, embedFailed: 0 };

  // ponytail: sequential chunks and per-row updates; Gemini free tier caps embed items at 100/minute, so a chunk throw stops the run and the next cron picks up the rest.
  let embedded = 0;
  let embedFailed = 0;
  for (let start = 0; start < pending.length; start += EMBED_CHUNK) {
    const chunk = pending.slice(start, start + EMBED_CHUNK);
    let vectors: number[][];
    try {
      vectors = await embedTexts(chunk.map((row) => row.text), "RETRIEVAL_DOCUMENT", apiKey);
    } catch (embedError) {
      console.error("[scrape-scholarships] embedding failed:", embedError);
      embedFailed += pending.length - start;
      break;
    }

    for (const [index, row] of chunk.entries()) {
      const { error: updateError } = await supabase
        .from("scholarships")
        .update({ embedding: JSON.stringify(vectors[index]), embedded_text_hash: row.hash })
        .eq("id", row.id);
      if (updateError) {
        embedFailed++;
        console.error(`[scrape-scholarships] failed to store embedding for ${row.id}:`, updateError);
      } else {
        embedded++;
      }
    }
  }
  return { embedded, embedFailed };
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

  const embedStats = await embedChangedRows(supabase);
  return NextResponse.json({ upserted: rows.length, deactivated: deactivateIds.length, failedUrls, ...embedStats });
}
