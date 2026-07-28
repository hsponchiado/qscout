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
  const { data, error } = await supabase.from("profiles").select("display_name, university, program, year_of_study, career_interests, skills, excluded_types").eq("id", userId).maybeSingle();
  if (error || !data) return null;
  return {
    name: data.display_name ?? "",
    university: data.university,
    program: data.program ?? "",
    year: data.year_of_study?.toString() ?? "",
    interests: data.career_interests ?? [],
    skills: data.skills ?? [],
    opportunityTypes: [],
    exclusions: data.excluded_types ?? []
  };
}

export async function saveProfile(profile: StudentProfile, userId: string) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.from("profiles").upsert({
    id: userId,
    display_name: profile.name,
    university: profile.university,
    program: profile.program,
    year_of_study: Number(profile.year) || null,
    career_interests: profile.interests,
    skills: profile.skills,
    excluded_types: profile.exclusions
  });
  if (error) throw error;
}
