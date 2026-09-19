"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { gsap } from "gsap";
import type { User } from "@supabase/supabase-js";
import { ChevronRight, Diamond, Hourglass, Sparkles } from "lucide-react";
import { Onboarding } from "./components/Onboarding";
import { AuthScreen } from "./components/AuthScreen";
import { ScholarshipTeaser } from "./components/ScholarshipTeaser";
import { ProductTour, type TourStep } from "./components/ProductTour";
import { getSupabaseClient, loadProfile, markTourSeen, readJson, saveProfile, saveSeenMatches, type StudentProfile } from "./lib/profile";
import { loadSavedAwards, type SavedAwardRef } from "./lib/saved-scholarships";
import { extractDeadline } from "./lib/deadline";
import { deriveStaticAnswers, scholarships, type AnswerValue } from "./lib/scholarships-data";
import { catalogueChecklist, catalogueEvaluation, emptyContext, findQuickWins, type CatalogueAward } from "./lib/catalogue-matching";
import { deadlineRows, newMatchRows, profileCompleteness, profileGaps, quickWinRows, subheadCount, type ActionRow, type ProfileFieldsInput, type QuickWinInput, type SavedAwardInput } from "./lib/home-actions";
import styles from "./page.module.css";

const CardNav = dynamic(() => import("./components/CardNav").then((m) => m.CardNav), { ssr: false });

const HOME_TOUR_STEPS: TourStep[] = [
  { target: "nav", title: "Get around QScout", body: "This is your navigation — jump to any part of QScout from here." },
  { target: "profile-card", title: "Your scholarship profile", body: "Your saved program, year, and funding preferences live here." },
  { target: "view-scholarships", title: "See your matches", body: "This takes you to your personalized matches, ranked and filterable." },
  { target: "quick-wins", title: "Close the gap", body: "These awards are one or two answers away from matching. Answer what’s missing and they move into your strong matches." },
  { target: "chat-launcher", title: "Ask a question", body: "Have a question? Ask the QScout assistant anytime." },
];

function getKingstonGreeting() {
  const hour = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "numeric", hour12: false }).format(new Date()));
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function formatFetchedAt(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", day: "numeric", month: "short" }).format(date);
}

function eligibilityHref(id: string) {
  return `/eligibility?kind=catalogue&id=${encodeURIComponent(id)}`;
}

function highlightHref(kind: "static" | "catalogue", id: string) {
  return `/scholarships?highlight=${encodeURIComponent(id)}&highlightKind=${kind}`;
}

function ActionRows({ rows }: { rows: ActionRow[] }) {
  return <>{rows.map((row) => <Link key={row.key} className={styles.row} href={row.href}>
    <span className={styles.rowTitle}>{row.title}</span>
    <span className={styles.rowDetail}>{row.detail}</span>
  </Link>)}</>;
}

export default function HomePage() {
  const [profile, setProfile] = useState<StudentProfile | null | undefined>(undefined);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [greeting, setGreeting] = useState("Good morning");
  const [authMode, setAuthMode] = useState<"teaser" | "sign-up" | "sign-in">("teaser");
  const [catalogue, setCatalogue] = useState<CatalogueAward[]>([]);
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [catalogueFetchedAt, setCatalogueFetchedAt] = useState<string | null>(null);
  const [savedRefs, setSavedRefs] = useState<SavedAwardRef[]>([]);
  const [staticAnswers, setStaticAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  const [catalogueAnswers, setCatalogueAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  const [newMatches, setNewMatches] = useState<ActionRow[]>([]);
  const greetingWordRef = useRef<HTMLSpanElement>(null);
  const greetingNameRef = useRef<HTMLSpanElement>(null);
  const greetingStarRef = useRef<HTMLSpanElement>(null);
  const seenMatchesDiffedRef = useRef(false);
  const hasProfile = Boolean(profile);
  const profileName = profile?.name;

  // The entrance is pure enhancement: CSS already renders the spans visible, and every exit path
  // (reduced motion, interruption, unmount) clears GSAP's inline styles back to that visible state.
  useLayoutEffect(() => {
    const targets = [greetingWordRef.current, greetingNameRef.current, greetingStarRef.current];
    if (targets.some((el) => !el)) return;
    const reset = () => gsap.set(targets, { clearProps: "all" });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      reset();
      return;
    }
    // gsap.fromTo() writes its hidden start state (opacity: 0) as an inline style synchronously,
    // but the tween only advances on requestAnimationFrame, which never fires in a hidden/backgrounded
    // tab — leaving the name stuck invisible forever. Skip the timeline entirely when hidden; the
    // spans stay at their CSS-visible default with no inline style written at all.
    if (document.visibilityState !== "visible") {
      return;
    }
    const [word, name, star] = targets;
    const timeline = gsap.timeline({ onComplete: reset });
    timeline
      .fromTo(word, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: "power3.out" }, 0)
      .fromTo(name, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: "power3.out" }, 0.2)
      .fromTo(star, { scale: 0, rotate: -45, opacity: 0 }, { scale: 1, rotate: 0, opacity: 1, duration: 0.4, ease: "back.out(2)" }, 0.45);
    return () => {
      timeline.progress(1).kill();
      reset();
    };
  }, [profileName]);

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

  // The same two device-local answer stores /scholarships reads, so home scores awards the
  // way the catalogue page does rather than from profile defaults alone.
  useEffect(() => {
    if (!hasProfile) return;
    setStaticAnswers(readJson<Record<string, Record<string, AnswerValue>>>(window.localStorage.getItem("qscout-scholarship-specific-answers"), {}));
    setCatalogueAnswers(readJson<Record<string, Record<string, AnswerValue>>>(window.localStorage.getItem("qscout-scholarship-catalogue-answers"), {}));
  }, [hasProfile]);

  // Same server-cached route /scholarships calls. A failure only sets "offline": the three
  // blocks that need the catalogue are then absent and the rest of the page still renders.
  useEffect(() => {
    if (!hasProfile) return;
    let cancelled = false;
    fetch("/api/scholarships")
      .then((response) => { if (!response.ok) throw new Error("Catalogue unavailable"); return response.json() as Promise<{ scholarships: CatalogueAward[]; fetchedAt: string }>; })
      .then((data) => { if (cancelled) return; setCatalogue(data.scholarships); setCatalogueFetchedAt(data.fetchedAt); setCatalogueStatus("ready"); })
      .catch(() => { if (!cancelled) setCatalogueStatus("offline"); });
    return () => { cancelled = true; };
  }, [hasProfile]);

  useEffect(() => {
    if (!user) { setSavedRefs([]); return; }
    loadSavedAwards(user.id).then(setSavedRefs);
  }, [user]);

  const context = useMemo(() => profile
    ? { ...emptyContext, ...profile, interests: profile.interests ?? emptyContext.interests, skills: profile.skills ?? emptyContext.skills, opportunityTypes: profile.opportunityTypes ?? emptyContext.opportunityTypes }
    : emptyContext, [profile]);

  const staticEvaluated = useMemo(() => {
    const defaults = deriveStaticAnswers(context);
    return scholarships.map((scholarship) => ({
      scholarship,
      // Manual answers win over the profile-derived default, same priority /scholarships uses.
      status: scholarship.evaluate({ ...defaults[scholarship.id], ...staticAnswers[scholarship.id] }).status,
    }));
  }, [context, staticAnswers]);

  const catalogueEvaluated = useMemo(() => catalogue.map((award) => ({
    award,
    status: catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status,
  })), [catalogue, context, catalogueAnswers]);

  const matchKeys = useMemo(() => [
    ...staticEvaluated.filter((item) => item.status === "match").map((item) => `static:${item.scholarship.id}`),
    ...catalogueEvaluated.filter((item) => item.status === "match").map((item) => `catalogue:${item.award.id}`),
  ], [staticEvaluated, catalogueEvaluated]);

  const awardTitles = useMemo(() => ({
    ...Object.fromEntries(scholarships.map((scholarship) => [`static:${scholarship.id}`, scholarship.title])),
    ...Object.fromEntries(catalogue.map((award) => [`catalogue:${award.id}`, award.title])),
  } as Record<string, string>), [catalogue]);

  // Only saved awards QScout can still resolve to a real award, and only the ones whose
  // description actually mentions a deadline — deadlineRows drops anything unparseable.
  const savedWithDeadlines = useMemo(() => savedRefs.flatMap((ref): SavedAwardInput[] => {
    const href = highlightHref(ref.kind, ref.id);
    if (ref.kind === "static") {
      const scholarship = scholarships.find((item) => item.id === ref.id);
      if (!scholarship) return [];
      const deadlineText = extractDeadline(`${scholarship.application} ${scholarship.requirements.join(" ")}`);
      return deadlineText ? [{ key: `static:${ref.id}`, title: scholarship.title, deadlineText, href }] : [];
    }
    const award = catalogue.find((item) => item.id === ref.id);
    if (!award) return [];
    const deadlineText = extractDeadline(award.details);
    return deadlineText ? [{ key: `catalogue:${ref.id}`, title: award.title, deadlineText, href }] : [];
  }), [savedRefs, catalogue]);

  const deadlines = useMemo(() => deadlineRows(savedWithDeadlines, new Date()), [savedWithDeadlines]);

  const quickWinAwards = useMemo(() => findQuickWins(catalogue, context, catalogueAnswers), [catalogue, context, catalogueAnswers]);
  const quickWins = useMemo(() => quickWinRows(quickWinAwards.map((award): QuickWinInput => ({
    key: `catalogue:${award.id}`,
    title: award.title,
    unresolvedCount: catalogueChecklist(award, context, catalogueAnswers[award.id] ?? {}).filter((item) => item.status !== "met").length,
    href: eligibilityHref(award.id),
  }))), [quickWinAwards, context, catalogueAnswers]);

  const profileFields = useMemo<ProfileFieldsInput>(() => ({
    program: profile?.program,
    year: profile?.year,
    academicStanding: profile?.academicStanding,
    financialNeed: profile?.financialNeed,
    residency: profile?.residency,
    eligibilityGroups: profile?.eligibilityGroups,
  }), [profile]);

  const gaps = useMemo(() => profileGaps(
    catalogueEvaluated.filter((item) => item.status === "review").map((item) => catalogueChecklist(item.award, context, catalogueAnswers[item.award.id] ?? {})),
    profileFields,
  ), [catalogueEvaluated, context, catalogueAnswers, profileFields]);

  // Capture the diff into state BEFORE persisting the new set, and only once per load: a stray
  // refresh must not eat the block mid-session, but it should be gone on the next genuine visit.
  useEffect(() => {
    if (!user || !profile || catalogueStatus !== "ready" || seenMatchesDiffedRef.current) return;
    seenMatchesDiffedRef.current = true;
    const { rows, seedOnly } = newMatchRows(matchKeys, profile.seenMatchIds, awardTitles);
    setNewMatches(seedOnly ? [] : rows);
    void saveSeenMatches(user.id, matchKeys);
  }, [user, profile, catalogueStatus, matchKeys, awardTitles]);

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

  const reviewCount = staticEvaluated.filter((item) => item.status === "review").length + catalogueEvaluated.filter((item) => item.status === "review").length;
  const blockCount = subheadCount([deadlines.length, quickWins.length, newMatches.length, gaps.length]);
  const settled = catalogueStatus !== "loading";
  const allClear = settled && blockCount === 0;
  const catalogueUpdated = formatFetchedAt(catalogueFetchedAt);

  return (
    <main className={styles.page}>
      <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>
      <CardNav />

      <div className={styles.shell}>
        <p className="eyebrow">BUILT FOR QUEEN&apos;S STUDENTS • SCHOLARSHIP MATCHES</p>
        <h1 className={`home-greeting ${styles.greeting}`}><span className="home-greeting-word" ref={greetingWordRef}>{greeting},</span><span className="home-greeting-name-row"><span className="home-greeting-name" ref={greetingNameRef}>{profile.name}.</span><span className="home-greeting-star" ref={greetingStarRef}>✦</span></span></h1>
        {!allClear && <p className={styles.subhead}>{blockCount > 0 ? `${blockCount} thing${blockCount === 1 ? "" : "s"} worth your time today.` : "Checking today’s scholarship activity…"}</p>}

        <div className={styles.tally}>
          <span className={styles.tallyNum}>{matchKeys.length}</span> strong
          <span className={styles.tallySep}>·</span>
          <span className={styles.tallyNum}>{reviewCount}</span> review
          <span className={styles.tallySep}>·</span>
          <span className={styles.tallyNum}>{savedRefs.length}</span> saved
          <span className={styles.tallySep}>·</span>
          <span className={styles.tallyNum}>{scholarships.length + catalogue.length}</span> routes
          <span className={styles.tallySep}>·</span>
          <Link className={styles.tallyLink} href="/scholarships" data-tour-step="view-scholarships">View my scholarships →</Link>
        </div>

        <div className="feed-title"><ProductTour steps={HOME_TOUR_STEPS} storageKey="qscout-tour-seen-home" seenOverride={profile.tourSeenHome ?? false} onSeenChange={() => { markTourSeen(user.id, "home"); setProfile((prev) => prev ? { ...prev, tourSeenHome: true } : prev); }} /></div>

        {allClear && <p className={styles.allClear}>You&apos;re all caught up. <Link href="/scholarships">Browse every funding route →</Link></p>}

        {/* All four blocks are <section> on purpose: page.module.css staggers them with
            .block:nth-of-type(2|3|4), which only counts siblings of the same tag. */}
        {deadlines.length > 0 && <section className={styles.block} aria-labelledby="home-block-deadlines">
          <div className={styles.blockHead}>
            <Hourglass className={styles.blockIcon} size={13} aria-hidden="true" />
            <h2 className={styles.blockLabel} id="home-block-deadlines">Your deadlines</h2>
            <span className={styles.blockCount}>{savedWithDeadlines.length}</span>
          </div>
          <ActionRows rows={deadlines} />
          {savedWithDeadlines.length > deadlines.length && <Link className={styles.blockMore} href="/scholarships?view=saved">Show all saved →</Link>}
        </section>}

        {quickWins.length > 0 && <section className={styles.block} data-tour-step="quick-wins" aria-labelledby="home-block-quick-wins">
          <div className={styles.blockHead}>
            <Diamond className={styles.blockIcon} size={13} aria-hidden="true" />
            <h2 className={styles.blockLabel} id="home-block-quick-wins">One answer away</h2>
            <span className={styles.blockCount}>{quickWinAwards.length}</span>
          </div>
          <ActionRows rows={quickWins} />
          {quickWinAwards.length > quickWins.length && <Link className={styles.blockMore} href="/scholarships?view=review">Show {quickWinAwards.length - quickWins.length} more →</Link>}
        </section>}

        {newMatches.length > 0 && <section className={styles.block} aria-labelledby="home-block-new">
          <div className={styles.blockHead}>
            <Sparkles className={styles.blockIcon} size={13} aria-hidden="true" />
            <h2 className={styles.blockLabel} id="home-block-new">New since your last visit</h2>
            <span className={styles.blockCount}>{newMatches.length}</span>
          </div>
          <ActionRows rows={newMatches} />
        </section>}

        {gaps.length > 0 && <section className={styles.block} aria-labelledby="home-block-profile">
          <div className={styles.blockHead}>
            <ChevronRight className={styles.blockIcon} size={13} aria-hidden="true" />
            <h2 className={styles.blockLabel} id="home-block-profile">Finish your profile</h2>
            <span className={styles.blockCount}>{gaps.length}</span>
          </div>
          {gaps.map((gap) => <Link key={gap.field} className={styles.row} href="/settings">
            <span className={styles.rowTitle}>{gap.label} unanswered</span>
            <span className={styles.rowDetail}>{gap.blocked} {gap.blocked === 1 ? "award" : "awards"} stuck in review</span>
          </Link>)}
        </section>}

        <div className={styles.footer} data-tour-step="profile-card">
          <p className={styles.footerProfile}>{profile.program || "Program not set"} · Year {profile.year || "—"} · profile {profileCompleteness(profileFields)}% · <Link className={styles.editLink} href="/settings">Edit →</Link></p>
          {catalogueUpdated && <p className={styles.footerMeta}>Catalogue updated {catalogueUpdated}</p>}
        </div>
      </div>
    </main>
  );
}
