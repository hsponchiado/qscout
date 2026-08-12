"use client";

import { getSupabaseClient } from "./profile";

export type SavedAwardRef = { kind: "static" | "catalogue"; id: string };

export async function loadSavedAwards(userId: string): Promise<SavedAwardRef[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const { data, error } = await supabase.from("saved_scholarships").select("award_kind, award_id").eq("user_id", userId);
  if (error || !data) return [];
  return data.map((row) => ({ kind: row.award_kind as SavedAwardRef["kind"], id: row.award_id as string }));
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
