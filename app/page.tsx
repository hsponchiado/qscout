"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import {
  Bell,
  Bookmark,
  BriefcaseBusiness,
  Clock3,
  ExternalLink,
  GraduationCap,
  Heart,
  MoreHorizontal,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { CardNav } from "./components/CardNav";
import { Onboarding } from "./components/Onboarding";
import { AuthScreen } from "./components/AuthScreen";
import { getSupabaseClient, loadProfile, saveProfile, type StudentProfile } from "./lib/profile";

type Opportunity = {
  id: string;
  category: string;
  title: string;
  organization: string;
  deadline: string | null;
  estimatedTime: string;
  description: string;
  match: string;
  tags: string[];
  color: string;
  sourceUrl: string;
  isPosting: boolean;
};

type OpportunityFilter = "Best matches" | "Research" | "Scholarships" | "Internships";

const scholarshipRequirements = [
  {
    label: "Queen’s eligibility",
    detail: "Confirm whether the award is for an applicant, a current undergraduate, a professional student, or a graduate student—and check the required year and program.",
  },
  {
    label: "Academic record",
    detail: "Merit-based awards commonly assess grades or academic standing. Keep your current transcript and program information ready.",
  },
  {
    label: "Financial need, when applicable",
    detail: "Bursaries require a financial-need assessment. Some Queen’s bursaries also require government student-aid applications such as OSAP.",
  },
  {
    label: "Application route",
    detail: "Check whether the award is automatic, submitted through the SOLUS Financial Aid & Awards Profile, or requires a separate faculty or external application.",
  },
  {
    label: "Personal eligibility criteria",
    detail: "Some awards are limited by citizenship or residency, faculty, community involvement, identity, athletics, or a specific field of study.",
  },
  {
    label: "Supporting materials and deadline",
    detail: "When requested, prepare statements, references, proof of enrollment, transcripts, and any financial or identity documentation before the award’s deadline.",
  },
] as const;

const apiUrl = process.env.NEXT_PUBLIC_QSCOUT_API_URL ?? "http://localhost:8000";

function categoryColor(category: string) {
  const value = category.toLowerCase();
  if (value.includes("scholar") || value.includes("award") || value.includes("fund")) return "amber";
  if (value.includes("intern") || value.includes("job")) return "blue";
  if (value.includes("volunteer") || value.includes("club")) return "teal";
  return "violet";
}

function matchesFilter(item: Opportunity, filter: OpportunityFilter) {
  if (filter === "Best matches") return true;
  const value = `${item.category} ${item.title} ${item.description} ${item.tags.join(" ")}`.toLowerCase();
  if (filter === "Research") return value.includes("research") || value.includes("lab") || value.includes("usra") || value.includes("fellowship");
  if (filter === "Scholarships") return value.includes("scholar") || value.includes("bursar") || value.includes("award") || value.includes("fund");
  if (filter === "Internships") return value.includes("intern") || value.includes("co-op") || value.includes("coop") || value.includes("apprentice");
  return false;
}

const programSignals: Record<string, string[]> = {
  Computing: ["computing", "software", "developer", "programming", "data", "analytics", "artificial intelligence", "machine learning", "cybersecurity", "technology", "web", "cloud", "devops", "robotics"],
  Commerce: ["commerce", "business", "finance", "accounting", "marketing", "consulting", "entrepreneur", "supply chain", "operations", "management", "economics", "sales", "strategy"],
  "Health Sciences": ["health", "clinical", "medical", "medicine", "nursing", "biomedical", "life science", "public health", "patient", "epidemiology", "neuroscience", "pharmacy", "wellness"],
  Engineering: ["engineering", "engineer", "mechanical", "civil", "electrical", "chemical", "mining", "materials", "aerospace", "energy", "robotics", "manufacturing", "infrastructure", "design"],
};

function relevanceScore(item: Opportunity, student: StudentProfile | null | undefined) {
  if (!student) return 0;
  const title = `${item.title} ${item.organization}`.toLowerCase();
  const text = `${title} ${item.category} ${item.description} ${item.tags.join(" ")}`.toLowerCase();
  const signals = programSignals[student.program] ?? [];
  let score = 0;
  for (const signal of signals) {
    if (title.includes(signal)) score += 6;
    else if (text.includes(signal)) score += 3;
  }
  for (const interest of student.interests) {
    const phrase = interest.toLowerCase().replace(/\s*&\s*/g, " ");
    if (text.includes(phrase)) score += 6;
    const words = interest.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3 && !["and", "the", "for"].includes(word));
    score += words.reduce((total, word) => total + (title.includes(word) ? 3 : text.includes(word) ? 1 : 0), 0);
  }
  if (student.opportunityTypes.some((type) => text.includes(type.toLowerCase().split(" ")[0]))) score += 2;
  return score;
}

function personalizedMatch(item: Opportunity, student: StudentProfile | null | undefined) {
  if (!student) return item.match;
  const score = relevanceScore(item, student);
  const interests = student.interests.slice(0, 2).join(" and ");
  if (score >= 10 && interests) return `Strong match for ${student.program} and your interest in ${interests}.`;
  if (score >= 5) return `Relevant to ${student.program} students exploring your selected interests.`;
  return `Worth a quick look as a ${student.program} student; confirm the role’s requirements on the source page.`;
}

function formatDeadline(value: string | null) {
  if (!value) return "See source";
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

function getKingstonGreeting() {
  const hour = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "numeric", hour12: false }).format(new Date()));
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function normalizeOpportunity(item: Record<string, unknown>): Opportunity {
  const category = String(item.category ?? "Opportunity");
  const sourceUrl = String(item.source_url ?? "#");
  const organization = String(item.organization ?? "Queen's University");
  return {
    id: String(item.id ?? sourceUrl),
    category,
    title: String(item.title ?? "Queen's opportunity"),
    organization,
    deadline: item.deadline ? String(item.deadline) : null,
    estimatedTime: String(item.estimated_time ?? "Varies"),
    description: String(item.description ?? "Open the official source for details."),
    match: item.is_posting === true ? `Individual posting collected from ${organization}.` : `From ${organization}'s public source.`,
    tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
    color: categoryColor(category),
    sourceUrl,
    isPosting: item.is_posting === true,
  };
}

export default function HomePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfile | null | undefined>(undefined);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [items, setItems] = useState<Opportunity[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [applied, setApplied] = useState<string[]>([]);
  const [feedStatus, setFeedStatus] = useState<"fallback" | "loading" | "live">("fallback");
  const [message, setMessage] = useState("Personalized scholarships, bursaries, and awards for your path.");
  const [greeting, setGreeting] = useState("Good morning");
  const [activeFilter, setActiveFilter] = useState<OpportunityFilter>("Scholarships");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const headerActionsRef = useRef<HTMLDivElement>(null);
  const searchedItems = searchQuery.trim()
    ? items.filter((item) => `${item.title} ${item.organization} ${item.category} ${item.description} ${item.tags.join(" ")}`.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : items;
  const matchingItems = searchedItems.filter((item) => matchesFilter(item, activeFilter));
  const personalizedItems = profile ? matchingItems.filter((item) => relevanceScore(item, profile) > 0) : matchingItems;
  const filteredItems = (personalizedItems.length > 0 ? personalizedItems : matchingItems).sort((left, right) => relevanceScore(right, profile) - relevanceScore(left, profile));
  const countFor = (filter: OpportunityFilter) => {
    const candidates = items.filter((item) => matchesFilter(item, filter));
    const personalized = profile ? candidates.filter((item) => relevanceScore(item, profile) > 0) : candidates;
    return personalized.length > 0 ? personalized.length : candidates.length;
  };
  const moveSpecular = (event: PointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
  };

  useEffect(() => {
    if (isSearchOpen) searchInputRef.current?.focus();
  }, [isSearchOpen]);

  useEffect(() => {
    if (!isSearchOpen && !isNotificationsOpen) return;
    const closeOnOutsideClick = (event: globalThis.PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !headerActionsRef.current?.contains(target)) {
        setIsSearchOpen(false);
        setIsNotificationsOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [isSearchOpen, isNotificationsOpen]);

  const remove = (id: string, text: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
    setMessage(text);
  };

  const toggleSaved = (id: string) => {
    setSaved((current) => {
      const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id];
      window.localStorage.setItem("qscout-saved-opportunities", JSON.stringify(next));
      return next;
    });
  };

  const markApplied = (id: string) => {
    setApplied((current) => {
      const next = current.includes(id) ? current : [...current, id];
      window.localStorage.setItem("qscout-applied-opportunities", JSON.stringify(next));
      return next;
    });
  };

  useEffect(() => {
    try {
      const storedSaved = JSON.parse(window.localStorage.getItem("qscout-saved-opportunities") ?? "[]");
      const storedApplied = JSON.parse(window.localStorage.getItem("qscout-applied-opportunities") ?? "[]");
      if (Array.isArray(storedSaved)) setSaved(storedSaved.map(String));
      if (Array.isArray(storedApplied)) setApplied(storedApplied.map(String));
    } catch {
      // Ignore malformed local preferences and start with empty progress lists.
    }
  }, []);

  useEffect(() => {
    const updateGreeting = () => setGreeting(getKingstonGreeting());
    updateGreeting();
    const interval = window.setInterval(updateGreeting, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("section") === "scholarships") setActiveFilter("Scholarships");
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setUser(null);
      return;
    }
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (user) loadProfile(user.id).then(setProfile);
    else setProfile(undefined);
  }, [user]);

  useEffect(() => {
    if (!profile) return;
    setItems([]);
    setFeedStatus("live");
    setMessage("Personalized scholarships, bursaries, and awards for your path.");
  }, [profile]);

  const completeOnboarding = async (nextProfile: StudentProfile) => {
    if (!user) return;
    await saveProfile(nextProfile, user.id);
    window.localStorage.setItem("qscout-opportunity-types", JSON.stringify(nextProfile.opportunityTypes));
    window.sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify(nextProfile));
    setProfile(nextProfile);
  };

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut();
  };

  if (user === undefined) return null;
  if (!user) return <AuthScreen />;
  if (profile === undefined) return null;
  if (!profile) return <Onboarding onComplete={completeOnboarding} />;

  return (
    <main className="shell">
      <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>
      <CardNav onSignOut={signOut} />

      <section className="content" id="digest">
        <header>
          <div>
            <p className="eyebrow">BUILT FOR QUEEN&apos;S STUDENTS • SCHOLARSHIP MATCHES</p>
            <h1>{greeting}, {profile.name} <span>✦</span></h1>
            <p className="subhead">{message}</p>
          </div>
          <div className="header-actions" ref={headerActionsRef}>
            <button className="icon-button" aria-label="Search opportunities" aria-expanded={isSearchOpen} aria-controls="dashboard-search" onClick={() => { setIsSearchOpen((current) => !current); setIsNotificationsOpen(false); }}><Search size={20} /></button>
            <button className="icon-button notification" aria-label="Notifications" aria-expanded={isNotificationsOpen} aria-controls="dashboard-notifications" onClick={() => { setIsNotificationsOpen((current) => !current); setIsSearchOpen(false); }}><Bell size={20} /><i /></button>
            {isSearchOpen && <div className="dashboard-popover dashboard-search-popover" id="dashboard-search"><label htmlFor="opportunity-search"><Search size={16} /><input ref={searchInputRef} id="opportunity-search" type="search" placeholder="Search opportunities" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} /></label>{searchQuery && <button type="button" className="popover-clear" onClick={() => setSearchQuery("")}>Clear search</button>}</div>}
            {isNotificationsOpen && <div className="dashboard-popover dashboard-notifications-popover" id="dashboard-notifications"><div className="popover-heading"><strong>Notifications</strong><button type="button" className="popover-close" aria-label="Close notifications" onClick={() => setIsNotificationsOpen(false)}><X size={15} /></button></div><div className="notification-item"><span className="notification-dot" />Your scholarship catalogue and eligibility workspace are ready.</div>{saved.length > 0 && <div className="notification-item"><span className="notification-dot saved-dot" />You have {saved.length} saved scholarship {saved.length === 1 ? "match" : "matches"} to review.</div>}{applied.length > 0 && <div className="notification-item"><span className="notification-dot applied-dot" />You have marked {applied.length} scholarship {applied.length === 1 ? "application" : "applications"} as applied.</div>}{saved.length === 0 && applied.length === 0 && <p className="notification-empty">You&apos;re all caught up.</p>}</div>}
          </div>
        </header>

        <div className="feed-title"><div><h2>Your scholarship dashboard</h2><p>Compare awards, answer eligibility questions, and keep track of what to apply for.</p></div></div>

        {activeFilter === "Scholarships" && <section className="scholarship-guide" aria-labelledby="scholarship-guide-title">
          <div className="scholarship-matcher">
            <div className="scholarship-guide-heading"><div><p className="type">PERSONALIZED SCHOLARSHIP MATCHER</p><h2>Your scholarship profile is ready</h2><p>QScout will use your program, year, and eligibility answers to narrow the catalogue. Each scholarship can still ask a specific follow-up when needed.</p></div><div className="scholarship-badge"><Sparkles size={18} />Tailored to you</div></div>
            <div className="scholarship-links"><span>{profile.program || "Your program"} · Year {profile.year || "—"} · {profile.opportunityTypes.length || "All"} funding routes selected</span><button className="scholarship-submit" type="button" onClick={() => router.push("/scholarships")}>View my scholarships <Sparkles size={16} /></button><button className="scholarship-submit" type="button" onClick={() => router.push("/settings")}>Update profile</button></div>
          </div>
          <div className="scholarship-guide-heading"><div><p className="type">QUEEN’S SCHOLARSHIPS &amp; AWARDS</p><h2 id="scholarship-guide-title">The requirements most awards have in common</h2><p>Use this as a preparation checklist. Every award has its own eligibility rules, and some Queen’s awards require no separate application.</p></div><div className="scholarship-badge"><Sparkles size={18} />Checklist</div></div>
          <div className="scholarship-grid">{scholarshipRequirements.map((requirement, index) => <div className="scholarship-requirement" key={requirement.label}><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{requirement.label}</h3><p>{requirement.detail}</p></div></div>)}</div>
          <div className="scholarship-note"><Sparkles size={16} /><p><b>Important:</b> automatic awards do not need a separate application. Need-based bursaries and many named awards may require the SOLUS Financial Aid &amp; Awards Profile or another application.</p></div>
          <div className="scholarship-links"><span>All scholarship requirements and questions appear inside the QScout match workspace.</span></div>
        </section>}

        {false && <div className="opportunity-list">
          {filteredItems.map((item) => (
            <article className="opportunity" key={item.id}>
              <div className={`opportunity-icon ${item.color}`}>{item.category.toLowerCase().includes("research") ? <GraduationCap size={24} /> : item.category.toLowerCase().includes("scholar") ? <Heart size={23} /> : <BriefcaseBusiness size={23} />}</div>
              <div className="opportunity-main">
                <div className="card-top"><span className="type">{item.category}</span><button className="dots" aria-label="More options"><MoreHorizontal size={20} /></button></div>
                <h3>{item.title}</h3>
                <p className="organization">{item.organization}</p>
                <p className="description">{item.description}</p>
                <div className="tag-row">{item.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div>
                <div className="match"><Sparkles size={15} />{personalizedMatch(item, profile)}</div>
                <div className="card-footer">
                  <div className="details"><span className="deadline"><Clock3 size={15} />Deadline <b>{formatDeadline(item.deadline)}</b></span><span>·</span><span>Est. {item.estimatedTime}</span></div>
                  <div className="feedback"><a className="source-link" href={item.sourceUrl} target="_blank" rel="noreferrer">View source <ExternalLink size={14} /></a><button onClick={() => remove(item.id, "Got it — we’ll tune your feed.")}><X size={16} />Not relevant</button><button onClick={() => toggleSaved(item.id)} className={saved.includes(item.id) ? "saved" : ""}><Bookmark size={16} />{saved.includes(item.id) ? "Saved" : "Save"}</button><button onClick={() => { markApplied(item.id); setMessage("Nice — we’ll remember that you applied and surface similar roles."); }} className="applied">{applied.includes(item.id) ? "Applied" : "Applied"}</button></div>
                </div>
              </div>
            </article>
          ))}
        </div>}
      </section>
    </main>
  );
}
