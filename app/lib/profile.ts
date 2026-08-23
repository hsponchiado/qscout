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
  exclusions: string[];
  studyStage?: string;
  academicStanding?: string;
  financialNeed?: string;
  residency?: string;
  eligibilityGroups?: string[];
  fundingAmount?: string;
  applicationEffort?: string;
  deadlineRemindersEnabled?: boolean;
  profileNudgeEmailsEnabled?: boolean;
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
    exclusions: data.excluded_types ?? [],
    studyStage: data.study_stage ?? undefined,
    academicStanding: data.academic_standing ?? undefined,
    financialNeed: data.financial_need ?? undefined,
    residency: data.residency ?? undefined,
    eligibilityGroups: data.eligibility_groups ?? [],
    fundingAmount: data.funding_amount ?? undefined,
    applicationEffort: data.application_effort ?? undefined,
    deadlineRemindersEnabled: data.deadline_reminders_enabled ?? true,
    profileNudgeEmailsEnabled: data.profile_nudge_emails_enabled ?? true,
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

const LOCAL_SCHOLARSHIP_DATA_KEYS = [
  "qscout-opportunity-types",
  "qscout-scholarship-profile",
  "qscout-scholarship-specific-answers",
  "qscout-scholarship-catalogue-answers",
];

// Sign-out is the privacy boundary for device-local data: these keys hold
// personal profile fields and self-disclosed eligibility answers (residency,
// financial need, identity groups) that should not silently reappear for
// the next person to use this device, or the next signed-out visit.
export function clearLocalScholarshipData() {
  for (const key of LOCAL_SCHOLARSHIP_DATA_KEYS) {
    try { window.localStorage.removeItem(key); } catch { /* best effort */ }
    try { window.sessionStorage.removeItem(key); } catch { /* best effort */ }
  }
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
    excluded_types: profile.exclusions,
    study_stage: profile.studyStage ?? null,
    academic_standing: profile.academicStanding ?? null,
    financial_need: profile.financialNeed ?? null,
    residency: profile.residency ?? null,
    eligibility_groups: profile.eligibilityGroups ?? [],
    funding_amount: profile.fundingAmount ?? null,
    application_effort: profile.applicationEffort ?? null,
    deadline_reminders_enabled: profile.deadlineRemindersEnabled ?? true,
    profile_nudge_emails_enabled: profile.profileNudgeEmailsEnabled ?? true,
  };
  const { error } = await supabase.from("profiles").upsert(values);
  if (!error) return;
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
    excluded_types: profile.exclusions,
  });
  if (legacy.error) throw legacy.error;
}
