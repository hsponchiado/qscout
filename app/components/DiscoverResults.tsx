"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock3, ExternalLink, Sparkles } from "lucide-react";

type DiscoverMode = "new" | "closing" | "interest";
type Opportunity = { id: string; title: string; organization: string; category: string; description: string; tags: string[]; deadline: string | null; sourceUrl: string; lastChecked: string | null; postedAt: string | null };

const apiUrl = process.env.NEXT_PUBLIC_QSCOUT_API_URL ?? "http://localhost:8000";
const interests = ["AI & machine learning", "Software engineering", "Data & analytics", "Cybersecurity & privacy", "Entrepreneurship & startups", "Finance & investing", "Marketing & communications", "Medicine & clinical care", "Biomedical & life sciences", "Public & global health", "Engineering design", "Energy & clean technology", "Research", "Internships & co-ops", "Scholarships & funding"];

const pageCopy: Record<DiscoverMode, { eyebrow: string; title: string; description: string }> = {
  new: { eyebrow: "DISCOVER • FRESH THIS WEEK", title: "New this week", description: "Fresh postings collected recently so you can see what just entered the feed." },
  closing: { eyebrow: "DISCOVER • DEADLINE WATCH", title: "Closing soon", description: "Opportunities with deadlines approaching within the next seven days." },
  interest: { eyebrow: "DISCOVER • FOLLOW YOUR CURIOSITY", title: "Browse by interest", description: "Choose a topic to explore postings connected to the areas you want to grow in." },
};

function normalize(item: Record<string, unknown>): Opportunity {
  return { id: String(item.id ?? item.source_url), title: String(item.title ?? "Opportunity"), organization: String(item.organization ?? "Organization"), category: String(item.category ?? "Opportunity"), description: String(item.description ?? "Open the source for details."), tags: Array.isArray(item.tags) ? item.tags.map(String) : [], deadline: item.deadline ? String(item.deadline) : null, sourceUrl: String(item.source_url ?? "#"), lastChecked: item.last_checked ? String(item.last_checked) : null, postedAt: item.posted_at ? String(item.posted_at) : null };
}

function daysUntil(value: string | null) {
  if (!value) return null;
  const deadline = new Date(`${value}T23:59:59`);
  if (Number.isNaN(deadline.getTime())) return null;
  return Math.ceil((deadline.getTime() - Date.now()) / 86_400_000);
}

function formatDeadline(value: string | null) {
  if (!value) return "No deadline listed";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

function interestMatches(item: Opportunity, interest: string) {
  const text = `${item.title} ${item.organization} ${item.category} ${item.description} ${item.tags.join(" ")}`.toLowerCase();
  const terms = interest.toLowerCase().split(/[^a-z0-9]+/).filter((term) => term.length > 3 && !["and", "the", "for"].includes(term));
  return terms.some((term) => text.includes(term));
}

export function DiscoverResults({ mode }: { mode: DiscoverMode }) {
  const [items, setItems] = useState<Opportunity[]>([]);
  const [selectedInterest, setSelectedInterest] = useState(interests[0]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const copy = pageCopy[mode];

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${apiUrl}/opportunities`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error("Feed unavailable"); return response.json() as Promise<unknown>; })
      .then((data) => { setItems(Array.isArray(data) ? data.map((item) => normalize(item as Record<string, unknown>)).filter((item) => item.sourceUrl !== "#") : []); setLoading(false); })
      .catch((error: unknown) => { if (error instanceof DOMException && error.name === "AbortError") return; setOffline(true); setLoading(false); });
    return () => controller.abort();
  }, []);

  const visibleItems = useMemo(() => {
    if (mode === "closing") return items.filter((item) => { const days = daysUntil(item.deadline); return days !== null && days >= 0 && days <= 7; }).sort((a, b) => (daysUntil(a.deadline) ?? 99) - (daysUntil(b.deadline) ?? 99));
    if (mode === "interest") return items.filter((item) => interestMatches(item, selectedInterest));
    const weekAgo = Date.now() - 7 * 86_400_000;
    return items.filter((item) => {
      if (!item.postedAt) return false;
      const posted = new Date(item.postedAt).getTime();
      return !Number.isNaN(posted) && posted >= weekAgo && posted <= Date.now();
    }).sort((a, b) => new Date(b.postedAt ?? 0).getTime() - new Date(a.postedAt ?? 0).getTime());
  }, [items, mode, selectedInterest]);

  return <main className="discover-page">
    <div className="discover-page-top"><Link className="discover-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><img src="/qscout-logo.png" alt="QScout" /></div>
    <section className="discover-hero"><p className="eyebrow">{copy.eyebrow}</p><h1>{copy.title}<span>✦</span></h1><p>{copy.description}</p></section>
    {mode === "interest" && <div className="interest-picker" aria-label="Choose an interest">{interests.map((interest) => <button className={selectedInterest === interest ? "selected" : ""} type="button" onClick={() => setSelectedInterest(interest)} key={interest}>{interest}</button>)}</div>}
    <section className="discover-card"><div className="discover-card-heading"><div><p className="type">{mode === "interest" ? `MATCHES FOR ${selectedInterest.toUpperCase()}` : "LIVE OPPORTUNITIES"}</p><h2>{loading ? "Loading postings…" : `${visibleItems.length} ${visibleItems.length === 1 ? "opportunity" : "opportunities"}`}</h2></div><div className="discover-badge"><Sparkles size={16} />Updated live</div></div>
      {loading && <div className="discover-empty"><Sparkles size={22} /><h3>Checking current postings</h3><p>We&apos;re collecting public opportunities for this view.</p></div>}
      {!loading && offline && <div className="discover-empty"><h3>Live postings are offline</h3><p>Start the QScout API, then refresh this page.</p><code>uvicorn app.main:app --reload</code></div>}
      {!loading && !offline && visibleItems.length === 0 && <div className="discover-empty"><h3>{mode === "new" ? "Nothing new this week yet" : "No matches yet"}</h3><p>{mode === "new" ? "Try again another time — we’ll keep watching for fresh postings." : mode === "closing" ? "Nothing in the feed closes within the next seven days. Check back soon." : "Try another interest or return to the main feed for more opportunities."}</p></div>}
      {!loading && !offline && visibleItems.length > 0 && <div className="discover-list">{visibleItems.map((item) => <article className="discover-opportunity" key={item.id}><div><span className="type">{item.category}</span><h3>{item.title}</h3><p className="discover-organization">{item.organization}</p><p className="discover-description">{item.description}</p><div className="discover-meta"><span><Clock3 size={14} />{mode === "closing" ? `${daysUntil(item.deadline)} days left` : `Deadline ${formatDeadline(item.deadline)}`}</span>{item.tags.slice(0, 3).map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div></div><a className="discover-open" href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label={`Open ${item.title}`}>View posting <ExternalLink size={14} /></a></article>)}</div>}
    </section>
  </main>;
}
