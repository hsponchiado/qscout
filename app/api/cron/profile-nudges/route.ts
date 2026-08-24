import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../../lib/supabase-admin";
import { emptyContext, findQuickWins, type CatalogueAward, type ScholarshipContext } from "../../../lib/catalogue-matching";
import { sendProfileNudgeEmail } from "../../../lib/profile-nudge-email";
import { getSiteUrl } from "../../../lib/site-url";

export const maxDuration = 60;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[profile-nudges] Supabase admin client is not configured (missing env vars)");
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  const { data: profileRows, error: queryError } = await supabase
    .from("profiles")
    .select("id, program, year_of_study, career_interests, skills, excluded_types, study_stage, academic_standing, financial_need, residency, eligibility_groups, funding_amount, application_effort")
    .eq("profile_nudge_emails_enabled", true);

  if (queryError || !profileRows) {
    console.error("[profile-nudges] Failed to query profiles:", queryError);
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  const siteUrl = getSiteUrl();
  let catalogueData: { scholarships: CatalogueAward[] };
  try {
    const catalogueResponse = await fetch(`${siteUrl}/api/scholarships`);
    if (!catalogueResponse.ok) {
      console.error(`[profile-nudges] Failed to fetch /api/scholarships: ${catalogueResponse.status}`);
      return NextResponse.json({ checked: 0, sent: 0 });
    }
    catalogueData = await catalogueResponse.json();
  } catch (fetchError) {
    console.error("[profile-nudges] Failed to fetch/parse /api/scholarships:", fetchError);
    return NextResponse.json({ checked: 0, sent: 0 });
  }

  let sent = 0;
  for (const row of profileRows) {
    const context: ScholarshipContext = {
      studyStage: row.study_stage ?? emptyContext.studyStage,
      residency: row.residency ?? emptyContext.residency,
      academicStanding: row.academic_standing ?? emptyContext.academicStanding,
      program: row.program ?? "",
      year: row.year_of_study?.toString() ?? "",
      interests: row.career_interests ?? [],
      skills: row.skills ?? [],
      opportunityTypes: [],
      exclusions: row.excluded_types ?? [],
      financialNeed: row.financial_need ?? emptyContext.financialNeed,
      eligibilityGroups: row.eligibility_groups ?? [],
      fundingAmount: row.funding_amount ?? emptyContext.fundingAmount,
      applicationEffort: row.application_effort ?? emptyContext.applicationEffort,
    };
    const quickWins = findQuickWins(catalogueData.scholarships, context);
    if (quickWins.length === 0) continue;

    const { data: userData, error: userError } = await supabase.auth.admin.getUserById(row.id as string);
    const email = userData?.user?.email;
    if (userError || !email) {
      console.error(`[profile-nudges] Could not resolve email for user ${row.id}:`, userError);
      continue;
    }

    const delivered = await sendProfileNudgeEmail(email, { userId: row.id as string, quickWins });
    if (!delivered) {
      console.error(`[profile-nudges] Resend send failed for user ${row.id}`);
      continue;
    }
    sent++;
  }

  return NextResponse.json({ checked: profileRows.length, sent });
}
