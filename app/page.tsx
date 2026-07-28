"use client";

import { useEffect, useState, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import {
  Bell,
  Bookmark,
  BriefcaseBusiness,
  ChevronDown,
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

const scholarshipSources = [
  { label: "Queen’s Financial Aid & Awards overview", url: "https://www.queensu.ca/registrar/financial-aid" },
  { label: "Current-student application forms and deadlines", url: "https://www.queensu.ca/registrar/financial-aid/application-forms" },
  { label: "Queen’s General Bursary eligibility", url: "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/general-bursary" },
  { label: "Ontario Graduate Scholarship requirements", url: "https://www.queensu.ca/grad-postdoc/grad-studies/funding/ontario-graduate-scholarship" },
] as const;

type ScholarshipAnswers = {
  studyStage: "current-undergrad" | "entering-undergrad" | "graduate";
  financialNeed: "yes" | "no" | "unsure";
  residency: "canadian" | "us" | "international" | "unsure";
  academicStanding: "strong" | "other" | "unsure";
  specialGroup: "none" | "indigenous" | "black-racialized" | "disability";
  athlete: "yes" | "no";
};

const scholarshipRecommendations = (answers: ScholarshipAnswers) => {
  const routes: { title: string; reason: string; url: string }[] = [];
  const undergrad = answers.studyStage !== "graduate";
  const needPossible = answers.financialNeed !== "no";

  if (answers.studyStage === "current-undergrad" && needPossible) {
    routes.push({
      title: "Queen’s General Bursary",
      reason: "A strong starting point for current undergraduates who may have demonstrated financial need. Government student-aid assessment may also be required.",
      url: "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/general-bursary",
    });
  }
  if (answers.studyStage === "entering-undergrad" && needPossible) {
    routes.push({
      title: "Undergraduate admission bursaries",
      reason: "Admission bursaries are designed for students entering first-year undergraduate studies and are assessed through the Financial Aid and Awards Profile in SOLUS.",
      url: "https://www.queensu.ca/registrar/financial-aid/application-required/future-students/admission-bursaries",
    });
  }
  if (answers.studyStage === "entering-undergrad" && needPossible && ["indigenous", "black-racialized", "disability"].includes(answers.specialGroup)) {
    routes.push({
      title: "Commitment Bursary",
      reason: "This route is for entering first-year students who self-identify with an underserved or underrepresented group and demonstrate financial need.",
      url: "https://www.queensu.ca/registrar/financial-aid/application-required/future-students/admission-bursaries",
    });
  }
  if (undergrad && answers.academicStanding !== "other") {
    routes.push({
      title: "Automatic undergraduate awards",
      reason: "Queen’s automatically considers eligible students for some grades-based admission or in-course awards, so check SOLUS and your faculty notifications even when no separate application is listed.",
      url: "https://www.queensu.ca/registrar/financial-aid",
    });
  }
  if (answers.studyStage === "graduate" && answers.academicStanding !== "other") {
    routes.push({
      title: "Ontario Graduate Scholarship (OGS)",
      reason: "OGS is a merit-based graduate scholarship. Queen’s lists a first-class/A- academic minimum for the applicable study stage.",
      url: "https://www.queensu.ca/grad-postdoc/grad-studies/funding/ontario-graduate-scholarship",
    });
  }
  if (answers.athlete === "yes" && answers.studyStage === "current-undergrad") {
    routes.push({
      title: "Athletic scholarships and bursaries",
      reason: "Upper-year students participating on a Queen’s inter-university team may be eligible for athletic awards; some named bursaries use the General Bursary application.",
      url: "https://www.queensu.ca/registrar/financial-aid/specific-students",
    });
  }
  if (answers.residency === "international" || answers.residency === "us") {
    routes.push({
      title: "International and U.S. student financial aid",
      reason: "Citizenship and residency can change which awards you can apply for, so start with Queen’s international/U.S. funding guidance before applying.",
      url: "https://www.queensu.ca/registrar/financial-aid",
    });
  }
  return routes;
};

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
  const [message, setMessage] = useState("Start the live collector to load individual research and internship postings.");
  const [greeting, setGreeting] = useState("Good morning");
  const [activeFilter, setActiveFilter] = useState<OpportunityFilter>("Best matches");
  const [scholarshipAnswers, setScholarshipAnswers] = useState<ScholarshipAnswers>({
    studyStage: "current-undergrad",
    financialNeed: "unsure",
    residency: "unsure",
    academicStanding: "unsure",
    specialGroup: "none",
    athlete: "no",
  });

  const matchingItems = items.filter((item) => matchesFilter(item, activeFilter));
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
    const controller = new AbortController();
    setFeedStatus("loading");
    fetch(`${apiUrl}/opportunities`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Opportunity API returned ${response.status}`);
        return response.json() as Promise<unknown>;
      })
      .then((data) => {
        if (!Array.isArray(data) || data.length === 0) throw new Error("No opportunities returned");
        const postings = data
          .map((item) => normalizeOpportunity(item as Record<string, unknown>))
          .filter((item) => item.isPosting);
        setItems(postings);
        setFeedStatus("live");
        setMessage("Fresh opportunities, matched to your path.");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setItems([]);
        setFeedStatus("fallback");
        setMessage("The live collector is offline. Start the QScout API to load individual postings.");
      });
    return () => controller.abort();
  }, [profile]);

  const completeOnboarding = async (nextProfile: StudentProfile) => {
    if (!user) return;
    await saveProfile(nextProfile, user.id);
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
            <p className="eyebrow">BUILT FOR QUEEN&apos;S STUDENTS • LIVE SOURCES</p>
            <h1>{greeting}, {profile.name} <span>✦</span></h1>
            <p className="subhead">{message}</p>
          </div>
          <div className="header-actions"><button className="icon-button" aria-label="Search"><Search size={20} /></button><button className="icon-button notification" aria-label="Notifications"><Bell size={20} /><i /></button></div>
        </header>

        <div className="filters">
          {(["Best matches", "Research", "Scholarships", "Internships"] as OpportunityFilter[]).map((filter) => (
            <button
              className={`filter ${activeFilter === filter ? "selected" : ""}`}
              key={filter}
              onClick={() => setActiveFilter(filter)}
              onPointerMove={moveSpecular}
              aria-pressed={activeFilter === filter}
            >
              {filter}{filter === "Best matches" && <span>{countFor(filter)}</span>}
            </button>
          ))}
        </div>
        <div className="feed-title"><div><h2>Your opportunity digest</h2><p>{feedStatus === "loading" ? "Checking for current individual postings…" : feedStatus === "live" ? "Updated from live public postings" : "Live collector offline"}</p></div><button className="sort">This week <ChevronDown size={16} /></button></div>

        {activeFilter === "Scholarships" && <section className="scholarship-guide" aria-labelledby="scholarship-guide-title">
          <div className="scholarship-matcher">
            <div className="scholarship-guide-heading"><div><p className="type">PERSONALIZED SCHOLARSHIP MATCHER</p><h2>Answer a few questions first</h2><p>These answers stay on this page for now. They help QScout point you toward the right Queen’s funding routes.</p></div><div className="scholarship-badge"><Sparkles size={18} />Tailored to you</div></div>
            <div className="scholarship-questions">
              <label>What are you applying as?<select value={scholarshipAnswers.studyStage} onChange={(event) => setScholarshipAnswers((current) => ({ ...current, studyStage: event.target.value as ScholarshipAnswers["studyStage"] }))}><option value="current-undergrad">Current undergraduate student</option><option value="entering-undergrad">Entering first-year undergraduate</option><option value="graduate">Graduate student or applicant</option></select></label>
              <label>Do you have financial need?<select value={scholarshipAnswers.financialNeed} onChange={(event) => setScholarshipAnswers((current) => ({ ...current, financialNeed: event.target.value as ScholarshipAnswers["financialNeed"] }))}><option value="yes">Yes</option><option value="no">No</option><option value="unsure">I&apos;m not sure</option></select></label>
              <label>Citizenship or residency<select value={scholarshipAnswers.residency} onChange={(event) => setScholarshipAnswers((current) => ({ ...current, residency: event.target.value as ScholarshipAnswers["residency"] }))}><option value="canadian">Canadian citizen or permanent resident</option><option value="us">U.S. student</option><option value="international">International student</option><option value="unsure">I&apos;m not sure</option></select></label>
              <label>Academic standing<select value={scholarshipAnswers.academicStanding} onChange={(event) => setScholarshipAnswers((current) => ({ ...current, academicStanding: event.target.value as ScholarshipAnswers["academicStanding"] }))}><option value="strong">Strong academic standing (around A-/80%+)</option><option value="other">Below that or not merit-focused</option><option value="unsure">I&apos;m not sure</option></select></label>
              <label>Special eligibility group<select value={scholarshipAnswers.specialGroup} onChange={(event) => setScholarshipAnswers((current) => ({ ...current, specialGroup: event.target.value as ScholarshipAnswers["specialGroup"] }))}><option value="none">None / prefer not to say</option><option value="indigenous">Indigenous student</option><option value="black-racialized">Black or racialized student</option><option value="disability">Student with a disability</option></select></label>
              <label>Are you a Queen&apos;s varsity athlete?<select value={scholarshipAnswers.athlete} onChange={(event) => setScholarshipAnswers((current) => ({ ...current, athlete: event.target.value as ScholarshipAnswers["athlete"] }))}><option value="no">No</option><option value="yes">Yes</option></select></label>
            </div>
            <button className="scholarship-submit" type="button" onClick={() => { window.sessionStorage.setItem("qscout-scholarship-answers", JSON.stringify(scholarshipAnswers)); router.push("/scholarships"); }}>Find my scholarships <Sparkles size={16} /></button>
          </div>
          <div className="scholarship-guide-heading"><div><p className="type">QUEEN’S SCHOLARSHIPS &amp; AWARDS</p><h2 id="scholarship-guide-title">The requirements most awards have in common</h2><p>Use this as a preparation checklist. Every award has its own eligibility rules, and some Queen’s awards require no separate application.</p></div><div className="scholarship-badge"><Sparkles size={18} />Checklist</div></div>
          <div className="scholarship-grid">{scholarshipRequirements.map((requirement, index) => <div className="scholarship-requirement" key={requirement.label}><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{requirement.label}</h3><p>{requirement.detail}</p></div></div>)}</div>
          <div className="scholarship-note"><Sparkles size={16} /><p><b>Important:</b> automatic awards do not need a separate application. Need-based bursaries and many named awards may require the SOLUS Financial Aid &amp; Awards Profile or another application.</p></div>
          <div className="scholarship-links"><span>Official Queen’s guides</span>{scholarshipSources.map((source) => <a href={source.url} target="_blank" rel="noreferrer" key={source.url}>{source.label}<ExternalLink size={13} /></a>)}</div>
        </section>}

        <div className="opportunity-list">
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
        </div>
        {feedStatus === "loading" && <div className="empty"><Sparkles size={24} /><h2>Loading live postings…</h2><p>Checking public job feeds for current research and internship roles.</p></div>}
        {feedStatus === "fallback" && <div className="empty"><Sparkles size={24} /><h2>Live postings are offline.</h2><p>Start the QScout API in a second terminal, then refresh this page.</p><code>uvicorn app.main:app --reload</code></div>}
        {feedStatus === "live" && filteredItems.length === 0 && activeFilter !== "Scholarships" && <div className="empty"><Sparkles size={24} /><h2>No {activeFilter.toLowerCase()} postings found.</h2><p>Try another category or check back soon as public sources are refreshed.</p></div>}
      </section>
    </main>
  );
}
