"use client";

import { getSupabaseClient } from "./profile";

export type FeedbackPost = {
  id: string;
  authorName: string;
  title: string;
  description: string | null;
  upvoteCount: number;
  createdAt: string;
  hasVoted: boolean;
  isOwnPost: boolean;
};

export type FeedbackPostRow = {
  id: string;
  user_id: string;
  author_name: string;
  title: string;
  description: string | null;
  upvote_count: number;
  created_at: string;
};

export function compareFeedbackPosts(a: FeedbackPost, b: FeedbackPost): number {
  return b.upvoteCount - a.upvoteCount || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

export function mergeFeedbackPosts(rows: FeedbackPostRow[], votedPostIds: Set<string>, currentUserId: string): FeedbackPost[] {
  return rows
    .map((row) => ({
      id: row.id,
      authorName: row.author_name,
      title: row.title,
      description: row.description,
      upvoteCount: row.upvote_count,
      createdAt: row.created_at,
      hasVoted: votedPostIds.has(row.id),
      isOwnPost: row.user_id === currentUserId,
    }))
    .sort(compareFeedbackPosts);
}

export async function loadFeedbackPosts(userId: string): Promise<FeedbackPost[]> {
  const supabase = getSupabaseClient();
  if (!supabase) return [];
  const [postsResult, votesResult] = await Promise.all([
    supabase.from("feedback_posts").select("id, user_id, author_name, title, description, upvote_count, created_at").is("deleted_at", null),
    supabase.from("feedback_votes").select("post_id").eq("user_id", userId),
  ]);
  if (postsResult.error || !postsResult.data) return [];
  const votedPostIds = new Set((votesResult.data ?? []).map((row) => row.post_id as string));
  return mergeFeedbackPosts(postsResult.data as FeedbackPostRow[], votedPostIds, userId);
}

export async function submitFeedbackPost(userId: string, authorName: string, title: string, description: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("feedback_posts").insert({ user_id: userId, author_name: authorName, title, description: description || null });
  if (error) throw error;
}

export async function toggleFeedbackVote(userId: string, postId: string, currentlyVoted: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  if (currentlyVoted) {
    const { error } = await supabase.from("feedback_votes").delete().eq("user_id", userId).eq("post_id", postId);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("feedback_votes").insert({ user_id: userId, post_id: postId });
    if (error) throw error;
  }
}

export async function deleteFeedbackPost(userId: string, postId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.from("feedback_posts").update({ deleted_at: new Date().toISOString() }).eq("user_id", userId).eq("id", postId);
  if (error) throw error;
}
