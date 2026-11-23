import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../lib/supabase-admin";
import { sources } from "../../lib/scholarship-scraper";
import type { CatalogueAward } from "../../lib/catalogue-matching";

// The underlying data only changes once/day (the cron scraper), so cache this route's
// response instead of hitting Supabase on every call -- this is the public, unauthenticated
// endpoint the signed-out ScholarshipTeaser fetches on every page load.
export const revalidate = 86400;

function toCatalogueAward(row: Record<string, unknown>): CatalogueAward {
  return {
    id: row.id as string,
    section: row.section as string,
    title: row.title as string,
    details: row.details as string,
    sourceUrl: row.source_url as string,
    sourceLabel: row.source_label as string,
    applicationRequired: row.application_required as boolean,
    audience: (row.audience as CatalogueAward["audience"]) ?? undefined,
  };
}

export async function GET() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[scholarships] Supabase admin client is not configured (missing env vars)");
    return NextResponse.json({ error: "Unable to load the scholarship catalogue." }, { status: 502 });
  }

  // Explicit columns: select("*") would ship each award's 768-number embedding to every visitor.
  const { data, error } = await supabase
    .from("scholarships")
    .select("id, section, title, details, source_url, source_label, application_required, audience, updated_at")
    .eq("is_active", true);
  if (error || !data || data.length === 0) {
    console.error("[scholarships] failed to read scholarships table:", error);
    return NextResponse.json({ error: "Unable to load the scholarship catalogue." }, { status: 502 });
  }

  const fetchedAt = data.reduce(
    (latest: string, row) => ((row.updated_at as string) > latest ? (row.updated_at as string) : latest),
    data[0].updated_at as string
  );
  const scholarships = data.map(toCatalogueAward);

  return NextResponse.json({ sourceUrl: sources[0].url, fetchedAt, scholarships });
}
