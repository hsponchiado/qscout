"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type StudentProfile = {
  name: string;
  university: string;
  program: string;
  year: string;
  interests: string[];
  skills: string[];
  opportunityTypes: string[];
  studyStage?: string;
  academicStanding?: string;
  financialNeed?: string;
  residency?: string;
  eligibilityGroups?: string[];
  fundingAmount?: string;
  deadlineRemindersEnabled?: boolean;
  profileNudgeEmailsEnabled?: boolean;
  tourSeenHome?: boolean;
  tourSeenScholarships?: boolean;
  seenMatchIds?: string[];
};

let client: SupabaseClient | null | undefined;

export function getSupabaseClient() {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client = url && anonKey ? createClient(url, anonKey) : null;
  return client;
}

export async function loadProfile(userId: string): Promise<StudentProfile | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error || !data) return null;
  return {
    name: titleCase(data.display_name ?? ""),
    university: data.university,
    program: data.program ?? "",
    year: data.year_of_study?.toString() ?? "",
    interests: data.career_interests ?? [],
    skills: data.skills ?? [],
    opportunityTypes: [],
    studyStage: data.study_stage ?? undefined,
    academicStanding: data.academic_standing ?? undefined,
    financialNeed: data.financial_need ?? undefined,
    residency: data.residency ?? undefined,
    eligibilityGroups: data.eligibility_groups ?? [],
    fundingAmount: data.funding_amount ?? undefined,
    deadlineRemindersEnabled: data.deadline_reminders_enabled ?? true,
    profileNudgeEmailsEnabled: data.profile_nudge_emails_enabled ?? true,
    tourSeenHome: data.tour_seen_home ?? false,
    tourSeenScholarships: data.tour_seen_scholarships ?? false,
    seenMatchIds: (data.seen_match_ids as string[] | null) ?? undefined,
  };
}

export function readJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export const APPLICATION_CHECKLIST_KEY = "qscout-application-checklist";

export const LOCAL_SCHOLARSHIP_DATA_KEYS: readonly string[] = [
  "qscout-opportunity-types",
  "qscout-scholarship-profile",
  "qscout-scholarship-specific-answers",
  "qscout-scholarship-catalogue-answers",
  APPLICATION_CHECKLIST_KEY,
];

// Sign-out is the privacy boundary for device-local data: these keys hold
// personal profile fields and self-disclosed eligibility answers (residency,
// financial need, identity groups) that should not silently reappear for
// the next person to use this device, or the next signed-out visit.
export function clearLocalScholarshipData() {
  for (const key of [...LOCAL_SCHOLARSHIP_DATA_KEYS, LOCAL_DATA_OWNER_KEY]) {
    try { window.localStorage.removeItem(key); } catch { /* best effort */ }
    try { window.sessionStorage.removeItem(key); } catch { /* best effort */ }
  }
}

// The keys above aren't namespaced by account, so a different account signing in on the same
// browser would otherwise inherit the previous account's answers (e.g. a stale identity "yes"
// turning an Indigenous-only bursary into a strong match). Called once a session is known: if the
// data belongs to another account it's dropped. With no owner recorded yet (data written before
// this marker existed) the current account adopts it rather than losing its own answers.
const LOCAL_DATA_OWNER_KEY = "qscout-local-data-owner";
export function claimLocalScholarshipData(userId: string) {
  try {
    const owner = window.localStorage.getItem(LOCAL_DATA_OWNER_KEY);
    if (owner && owner !== userId) clearLocalScholarshipData();
    window.localStorage.setItem(LOCAL_DATA_OWNER_KEY, userId);
  } catch { /* storage unavailable: nothing to protect */ }
}

function titleCase(value: string) {
  return value.trim().toLowerCase().replace(/\p{L}+/gu, (word) => word[0].toUpperCase() + word.slice(1));
}

export async function saveProfile(profile: StudentProfile, userId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const name = titleCase(profile.name);
  const values = {
    id: userId,
    display_name: name,
    university: profile.university,
    program: profile.program,
    year_of_study: Number(profile.year) || null,
    career_interests: profile.interests,
    skills: profile.skills,
    study_stage: profile.studyStage ?? null,
    academic_standing: profile.academicStanding ?? null,
    financial_need: profile.financialNeed ?? null,
    residency: profile.residency ?? null,
    eligibility_groups: profile.eligibilityGroups ?? [],
    funding_amount: profile.fundingAmount ?? null,
    deadline_reminders_enabled: profile.deadlineRemindersEnabled ?? true,
    profile_nudge_emails_enabled: profile.profileNudgeEmailsEnabled ?? true,
  };
  const { error } = await supabase.from("profiles").upsert(values);
  if (!error) {
    window.dispatchEvent(new Event("qscout-profile-saved"));
    return;
  }
  // 42703 is Postgres's native "undefined column" error; PGRST204 is
  // PostgREST's equivalent when a column is missing from its schema cache
  // (the actual code Supabase's REST API returns for this case).
  if (error.code !== "42703" && error.code !== "PGRST204") throw error;
  // Older projects may not have the optional scholarship columns yet. Keep
  // the core profile save working until the migration is run.
  const legacy = await supabase.from("profiles").upsert({
    id: userId,
    display_name: name,
    university: profile.university,
    program: profile.program,
    year_of_study: Number(profile.year) || null,
    career_interests: profile.interests,
    skills: profile.skills,
  });
  if (legacy.error) throw legacy.error;
  window.dispatchEvent(new Event("qscout-profile-saved"));
}

// Fire-and-forget: called from a UI transition (the tour closing) with no error-display
// path. Worst case on failure is the tour auto-showing once more than ideal on a later
// visit, which is harmless -- so this logs rather than throwing.
export async function markTourSeen(userId: string, tour: "home" | "scholarships"): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const column = tour === "home" ? "tour_seen_home" : "tour_seen_scholarships";
  const { error } = await supabase.from("profiles").update({ [column]: true }).eq("id", userId);
  if (error) console.error("Failed to persist tour-seen state", error);
}

// Fire-and-forget, same pattern as markTourSeen above: called from a UI transition with no
// error-display path, so this logs rather than throwing. saveProfile deliberately never
// writes this column -- it runs from Settings/Onboarding and would overwrite the seen set
// with whatever the form holds. This is the only writer.
export async function saveSeenMatches(userId: string, keys: string[]): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("profiles").update({ seen_match_ids: keys }).eq("id", userId);
  if (error) console.error("Failed to persist seen scholarship matches", error);
}
