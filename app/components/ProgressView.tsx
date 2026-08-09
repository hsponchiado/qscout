"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bookmark, BriefcaseBusiness, Clock3, ExternalLink, Sparkles } from "lucide-react";

type ProgressMode = "saved" | "applications";
type Opportunity = { id: string; title: string; organization: string; category: string; description: string; deadline: string | null; sourceUrl: string };

const apiUrl = process.env.NEXT_PUBLIC_QSCOUT_API_URL ?? "http://localhost:8000";
const copy: Record<ProgressMode, { eyebrow: string; title: string; description: string; key: string }> = {
  saved: { eyebrow: "MY PROGRESS • BOOKMARKED", title: "Saved opportunities", description: "Keep promising roles here while you compare deadlines, requirements, and fit.", key: "qscout-saved-opportunities" },
  applications: { eyebrow: "MY PROGRESS • APPLICATIONS", title: "Applications", description: "A simple place to keep track of the opportunities you’ve decided to pursue.", key: "qscout-applied-opportunities" },
};

function normalize(item: Record<string, unknown>): Opportunity {
  return { id: String(item.id ?? item.source_url), title: String(item.title ?? "Opportunity"), organization: String(item.organization ?? "Organization"), category: String(item.category ?? "Opportunity"), description: String(item.description ?? "Open the source for details."), deadline: item.deadline ? String(item.deadline) : null, sourceUrl: String(item.source_url ?? "#") };
}

function formatDeadline(value: string | null) {
  if (!value) return "See source";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

export function ProgressView({ mode }: { mode: ProgressMode }) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [items, setItems] = useState<Opportunity[]>([]);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const view = copy[mode];

  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(view.key) ?? "[]");
      setIds(Array.isArray(stored) ? stored.map(String) : []);
    } catch {
      setIds([]);
    }
    const controller = new AbortController();
    fetch(`${apiUrl}/opportunities`, { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error("Feed unavailable"); return response.json() as Promise<unknown>; })
      .then((data) => { setItems(Array.isArray(data) ? data.map((item) => normalize(item as Record<string, unknown>)) : []); setLoading(false); })
      .catch((error: unknown) => { if (error instanceof DOMException && error.name === "AbortError") return; setOffline(true); setLoading(false); });
    return () => controller.abort();
  }, [view.key]);

  const trackedItems = ids === null ? [] : items.filter((item) => ids.includes(item.id));

  return <main className="progress-page">
    <div className="progress-page-top"><Link className="progress-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><img src="/qscout-logo.png" alt="QScout" /></div>
    <section className="progress-hero"><p className="eyebrow">{view.eyebrow}</p><h1>{view.title}<span>✦</span></h1><p>{view.description}</p></section>
    <section className="progress-card"><div className="progress-card-heading"><div><p className="type">{mode === "saved" ? "YOUR SHORTLIST" : "YOUR TRACKER"}</p><h2>{loading ? "Loading…" : `${trackedItems.length} ${trackedItems.length === 1 ? "opportunity" : "opportunities"}`}</h2></div><div className="progress-badge">{mode === "saved" ? <Bookmark size={16} /> : <BriefcaseBusiness size={16} />}{mode === "saved" ? "Saved for later" : "Marked applied"}</div></div>
      {loading && <div className="progress-empty"><Sparkles size={22} /><h3>Loading your progress</h3><p>We&apos;re finding the postings connected to this list.</p></div>}
      {!loading && offline && <div className="progress-empty"><h3>Live postings are offline</h3><p>Start the QScout API, then refresh this page.</p><code>uvicorn app.main:app --reload</code></div>}
      {!loading && !offline && trackedItems.length === 0 && <div className="progress-empty"><Sparkles size={22} /><h3>{mode === "saved" ? "Nothing saved yet" : "No applications yet"}</h3><p>{mode === "saved" ? "Use Save on any opportunity to build your shortlist." : "Use Applied when you submit an application, and it will appear here."}</p><Link className="progress-action" href="/">Browse opportunities</Link></div>}
      {!loading && !offline && trackedItems.length > 0 && <div className="progress-list">{trackedItems.map((item) => <article className="progress-opportunity" key={item.id}><div><span className="type">{item.category}</span><h3>{item.title}</h3><p className="progress-organization">{item.organization}</p><p className="progress-description">{item.description}</p><span className="progress-deadline"><Clock3 size={14} />Deadline {formatDeadline(item.deadline)}</span></div><a className="progress-open" href={item.sourceUrl} target="_blank" rel="noreferrer">View posting <ExternalLink size={14} /></a></article>)}</div>}
    </section>
  </main>;
}
