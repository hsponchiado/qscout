"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import type { User } from "@supabase/supabase-js";
import { Sparkles } from "lucide-react";
import { Onboarding } from "./components/Onboarding";
import { AuthScreen } from "./components/AuthScreen";
import { ScholarshipTeaser } from "./components/ScholarshipTeaser";
import { ProductTour, type TourStep } from "./components/ProductTour";
import { getSupabaseClient, loadProfile, markTourSeen, saveProfile, type StudentProfile } from "./lib/profile";

const CardNav = dynamic(() => import("./components/CardNav").then((m) => m.CardNav), { ssr: false });

const scholarshipRequirements = [
  {
    label: "Queen’s eligibility",
    detail: "Confirm whether the award is for an applicant, a current undergraduate, a professional student, or a graduate student, and check the required year and program.",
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

const HOME_TOUR_STEPS: TourStep[] = [
  { target: "nav", title: "Get around QScout", body: "This is your navigation — jump to any part of QScout from here." },
  { target: "profile-card", title: "Your scholarship profile", body: "Your saved program, year, and funding preferences live here." },
  { target: "view-scholarships", title: "See your matches", body: "This takes you to your personalized matches, ranked and filterable." },
  { target: "checklist", title: "Prep checklist", body: "A quick-reference checklist of what most Queen's awards ask for." },
  { target: "chat-launcher", title: "Ask a question", body: "Have a question? Ask the QScout assistant anytime." },
];

function getKingstonGreeting() {
  const hour = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "numeric", hour12: false }).format(new Date()));
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function HomePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfile | null | undefined>(undefined);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [message, setMessage] = useState("Personalized scholarships, bursaries, and awards for your path.");
  const [greeting, setGreeting] = useState("Good morning");
  const [authMode, setAuthMode] = useState<"teaser" | "sign-up" | "sign-in">("teaser");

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
    setMessage("Personalized scholarships, bursaries, and awards for your path.");
  }, [profile]);

  const completeOnboarding = async (nextProfile: StudentProfile) => {
    if (!user) return;
    await saveProfile(nextProfile, user.id);
    window.localStorage.setItem("qscout-opportunity-types", JSON.stringify(nextProfile.opportunityTypes));
    window.sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify(nextProfile));
    setProfile(nextProfile);
  };

  if (user === undefined) return null;
  if (!user) {
    if (authMode === "teaser") {
      return <ScholarshipTeaser onCreateAccount={() => setAuthMode("sign-up")} onSignIn={() => setAuthMode("sign-in")} />;
    }
    return <AuthScreen initialMode={authMode} />;
  }
  if (profile === undefined) return null;
  if (!profile) return <Onboarding onComplete={completeOnboarding} />;

  return (
    <main className="shell">
      <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>
      <CardNav />

      <section className="content" id="digest">
        <header>
          <div>
            <p className="eyebrow">BUILT FOR QUEEN&apos;S STUDENTS • SCHOLARSHIP MATCHES</p>
            <h1>{greeting}, {profile.name} <span>✦</span></h1>
            <p className="subhead">{message}</p>
          </div>
        </header>

        <div className="feed-title"><div><h2>Your scholarship dashboard</h2></div><ProductTour steps={HOME_TOUR_STEPS} storageKey="qscout-tour-seen-home" seenOverride={profile.tourSeenHome ?? false} onSeenChange={() => { markTourSeen(user.id, "home"); setProfile((prev) => prev ? { ...prev, tourSeenHome: true } : prev); }} /></div>

        <section className="scholarship-guide" aria-labelledby="scholarship-guide-title">
          <div className="scholarship-matcher" data-tour-step="profile-card">
            <div className="scholarship-guide-heading"><div><p className="type">PERSONALIZED SCHOLARSHIP MATCHER</p><h2>Your scholarship profile is ready</h2><p>QScout will use your program, year, and eligibility answers to narrow the catalogue. Each scholarship can still ask a specific follow-up when needed.</p></div><div className="scholarship-badge">Tailored to you</div></div>
            <div className="scholarship-links"><span>{profile.program || "Your program"} · Year {profile.year || "-"} · {profile.opportunityTypes.length || "All"} funding routes selected</span><div className="scholarship-actions"><button className="scholarship-submit" type="button" data-tour-step="view-scholarships" onClick={() => router.push("/scholarships")}>View my scholarships <Sparkles size={16} /></button><button className="scholarship-submit" type="button" onClick={() => router.push("/settings")}>Update profile</button></div></div>
          </div>
          <div className="scholarship-guide-heading"><div><p className="type">QUEEN’S SCHOLARSHIPS &amp; AWARDS</p><h2 id="scholarship-guide-title">The requirements most awards have in common</h2><p>Use this as a preparation checklist. Every award has its own eligibility rules, and some Queen’s awards require no separate application.</p></div><div className="scholarship-badge">Checklist</div></div>
          <div className="scholarship-grid" data-tour-step="checklist">{scholarshipRequirements.map((requirement, index) => <div className="scholarship-requirement" key={requirement.label}><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{requirement.label}</h3><p>{requirement.detail}</p></div></div>)}</div>
          <div className="scholarship-note"><Sparkles size={16} /><p><b>Important:</b> automatic awards do not need a separate application. Need-based bursaries and many named awards may require the SOLUS Financial Aid &amp; Awards Profile or another application.</p></div>
          <div className="scholarship-links"><span>All scholarship requirements and questions appear inside the QScout match workspace.</span></div>
        </section>
      </section>
    </main>
  );
}
