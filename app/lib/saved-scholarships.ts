"use client";

import { getSupabaseClient } from "./profile";

export type ApplicationStatus = "not-started" | "in-progress" | "submitted" | "awarded" | "not-awarded";

export const APPLICATION_STATUS_OPTIONS: { value: ApplicationStatus; label: string }[] = [
  { value: "not-started", label: "Not started" },
  { value: "in-progress", label: "In progress" },
  { value: "submitted", label: "Submitted" },
  { value: "awarded", label: "Awarded" },
  { value: "not-awarded", label: "Not awarded" },
];

export type SavedAwardRef = { kind: "static" | "catalogue"; id: string; status: ApplicationStatus };

export async function loadSavedAwards(userId: string): Promise<SavedAwardRef[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase.from("saved_scholarships").select("award_kind, award_id, application_status").eq("user_id", userId);
  if (error || !data) return [];
  return data.map((row) => ({ kind: row.award_kind as SavedAwardRef["kind"], id: row.award_id as string, status: (row.application_status ?? "not-started") as ApplicationStatus }));
}

export async function saveAward(userId: string, kind: SavedAwardRef["kind"], id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("saved_scholarships").upsert({ user_id: userId, award_kind: kind, award_id: id }, { onConflict: "user_id,award_kind,award_id" });
  if (error) throw error;
}

export async function unsaveAward(userId: string, kind: SavedAwardRef["kind"], id: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("saved_scholarships").delete().eq("user_id", userId).eq("award_kind", kind).eq("award_id", id);
  if (error) throw error;
}

export async function setApplicationStatus(userId: string, kind: SavedAwardRef["kind"], id: string, status: ApplicationStatus): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("saved_scholarships").update({ application_status: status, application_status_updated_at: new Date().toISOString() }).eq("user_id", userId).eq("award_kind", kind).eq("award_id", id);
  if (error) throw error;
}
