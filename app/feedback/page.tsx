"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MessageSquarePlus, ThumbsUp, Trash2 } from "lucide-react";
import { getSupabaseClient, loadProfile } from "../lib/profile";
import { compareFeedbackPosts, deleteFeedbackPost, loadFeedbackPosts, submitFeedbackPost, toggleFeedbackVote, type FeedbackPost } from "../lib/feedback";
import Logo from "../components/Logo";

export default function FeedbackPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [authorName, setAuthorName] = useState("A QScout student");
  const [posts, setPosts] = useState<FeedbackPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) { setMessage("Connect Supabase to use the feedback board."); setLoading(false); return; }
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setMessage("Sign in to view and share feedback."); setLoading(false); return; }
      setUserId(data.user.id);
      const profile = await loadProfile(data.user.id);
      if (profile?.name) setAuthorName(profile.name);
      setPosts(await loadFeedbackPosts(data.user.id));
      setLoading(false);
    }).catch(() => { setMessage("We couldn't load the feedback board. Please try again."); setLoading(false); });
  }, []);

  const submit = async () => {
    if (!userId || !title.trim()) return;
    setSubmitting(true);
    try {
      await submitFeedbackPost(userId, authorName, title.trim(), description.trim());
      setTitle(""); setDescription("");
      setPosts(await loadFeedbackPosts(userId));
    } catch { setMessage("We couldn't submit your feedback. Please try again."); }
    setSubmitting(false);
  };

  const vote = async (post: FeedbackPost) => {
    if (!userId) return;
    const wasVoted = post.hasVoted;
    setPosts((current) => [...current.map((item) => item.id === post.id ? { ...item, hasVoted: !wasVoted, upvoteCount: item.upvoteCount + (wasVoted ? -1 : 1) } : item)].sort(compareFeedbackPosts));
    try {
      await toggleFeedbackVote(userId, post.id, wasVoted);
    } catch {
      setPosts((current) => [...current.map((item) => item.id === post.id ? { ...item, hasVoted: wasVoted, upvoteCount: item.upvoteCount + (wasVoted ? 1 : -1) } : item)].sort(compareFeedbackPosts));
    }
  };

  const confirmDelete = async (postId: string) => {
    if (!userId) return;
    const previousPosts = posts;
    setPosts((current) => current.filter((item) => item.id !== postId));
    setPendingDeleteId(null);
    try { await deleteFeedbackPost(userId, postId); } catch { setPosts(previousPosts); }
  };

  if (loading) return <main className="settings-page"><div className="settings-loading"><p>Loading feedback…</p></div></main>;
  if (!userId) return <main className="settings-page"><div className="settings-loading"><h1>Feedback</h1><p>{message}</p><Link className="settings-back" href="/">Back to QScout</Link></div></main>;

  return <main className="settings-page">
    <div className="settings-top"><Link className="settings-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><Link href="/" aria-label="QScout home"><Logo /></Link></div>
    <section className="settings-hero"><p className="eyebrow">YOUR VOICE • FEEDBACK</p><h1>Tell us what to build next<span>✦</span></h1><p>Share an idea, or upvote what other students already suggested. The most-upvoted ideas are what we look at first.</p></section>

    <form className="settings-card feedback-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <label className="feedback-field">Title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Add dark mode" maxLength={120} required /></label>
      <label className="feedback-field">Description <em>optional</em><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Any more detail that would help us understand this idea" rows={3} maxLength={2000} /></label>
      {message && <p className="feedback-message">{message}</p>}
      <button className="settings-save" type="submit" disabled={submitting || !title.trim()}><MessageSquarePlus size={16} />{submitting ? "Submitting…" : "Submit feedback"}</button>
    </form>

    <section className="settings-card feedback-list">
      {posts.length === 0 && <p className="feedback-empty">No feedback yet — be the first to share an idea.</p>}
      {posts.map((post) => <article className="feedback-post" key={post.id}>
        <button type="button" className={post.hasVoted ? "feedback-vote selected" : "feedback-vote"} onClick={() => void vote(post)} aria-pressed={post.hasVoted}>
          <ThumbsUp size={14} />{post.upvoteCount}
        </button>
        <div className="feedback-post-body">
          <h3>{post.title}</h3>
          {post.description && <p>{post.description}</p>}
          <p className="feedback-post-meta">{post.authorName} · {new Date(post.createdAt).toLocaleDateString()}</p>
        </div>
        {post.isOwnPost && (pendingDeleteId === post.id
          ? <div className="feedback-delete-confirm">
              <span>Delete this post?</span>
              <button type="button" onClick={() => void confirmDelete(post.id)}>Yes, delete</button>
              <button type="button" onClick={() => setPendingDeleteId(null)}>Cancel</button>
            </div>
          : <button type="button" className="feedback-delete" onClick={() => setPendingDeleteId(post.id)} aria-label="Delete your feedback post"><Trash2 size={14} /></button>)}
      </article>)}
    </section>
  </main>;
}
