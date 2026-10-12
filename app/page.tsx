"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import type { User } from "@supabase/supabase-js";
import { Onboarding } from "./components/Onboarding";
import { AuthScreen } from "./components/AuthScreen";
import { ScholarshipTeaser } from "./components/ScholarshipTeaser";
import { ProductTour, type TourStep } from "./components/ProductTour";
import { claimLocalScholarshipData, getSupabaseClient, loadProfile, markTourSeen, readJson, saveProfile, saveSeenMatches, type StudentProfile } from "./lib/profile";
import { parsePostAuth, type PostAuth } from "./lib/post-auth";
import { loadSavedAwards, saveAward, type SavedAwardRef } from "./lib/saved-scholarships";
import { deriveStaticAnswers, scholarships, type AnswerValue } from "./lib/scholarships-data";
import { catalogueChecklist, catalogueEvaluation, catalogueRelevance, emptyContext, findQuickWins, type CatalogueAward } from "./lib/catalogue-matching";
import { extractDeadline } from "./lib/deadline";
import { awardFacts } from "./lib/award-facts";
import { deadlineRows, matchReasons, newMatchRows, pickOfTheDay, questionQueue, rankHomeAwards, recommendedAwards, MAX_ROWS, type ActionRow, type HomeAward, type QuestionCard, type SavedAwardInput } from "./lib/home-actions";
import { MatchHero } from "./components/home/MatchHero";
import { TodaysPick } from "./components/home/TodaysPick";
import { RecommendedCards } from "./components/home/RecommendedCards";
import { OneAnswerAway } from "./components/home/OneAnswerAway";
import { UpcomingDeadlines } from "./components/home/UpcomingDeadlines";
import { HowItWorks, FinalCta } from "./components/home/HowItWorks";
import styles from "./page.module.css";

const CardNav = dynamic(() => import("./components/CardNav").then((m) => m.CardNav), { ssr: false });

const HOME_TOUR_STEPS: TourStep[] = [
  { target: "nav", title: "Get around QScout", body: "This is your navigation — jump to any part of QScout from here." },
  { target: "profile-card", title: "Your scholarship profile", body: "Your saved program and year sit here — Edit takes you to the rest of your answers." },
  { target: "view-scholarships", title: "See your matches", body: "This takes you to your personalized matches, ranked and filterable." },
  { target: "today-pick", title: "Today’s pick", body: "A daily pick plus any questions that are one answer away from a clearer result." },
  { target: "recommended-deadlines", title: "Recommendations and deadlines", body: "Your recommended matches and upcoming deadlines, all in one place." },
  { target: "chat-launcher", title: "Ask a question", body: "Have a question? Ask the QScout assistant anytime." },
];

function getKingstonGreeting() {
  const hour = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", hour: "numeric", hour12: false }).format(new Date()));
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function eligibilityHref(kind: "static" | "catalogue", id: string) {
  return `/eligibility?kind=${kind}&id=${encodeURIComponent(id)}`;
}

function highlightHref(kind: "static" | "catalogue", id: string) {
  return `/scholarships?highlight=${encodeURIComponent(id)}&highlightKind=${kind}`;
}

function formatFetchedAt(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", day: "numeric", month: "short" }).format(date);
}

export default function HomePage() {
  const [profile, setProfile] = useState<StudentProfile | null | undefined>(undefined);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [greeting, setGreeting] = useState("Good morning");
  const [authMode, setAuthMode] = useState<"teaser" | "sign-up" | "sign-in" | "forgot">("teaser");
  const [catalogue, setCatalogue] = useState<CatalogueAward[]>([]);
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [catalogueFetchedAt, setCatalogueFetchedAt] = useState<string | null>(null);
  const [savedRefs, setSavedRefs] = useState<SavedAwardRef[]>([]);
  const [staticAnswers, setStaticAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  const [catalogueAnswers, setCatalogueAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  const [newMatches, setNewMatches] = useState<ActionRow[]>([]);
  // Captured once per mount so the daily pick can't change under the student mid-session.
  const [today] = useState(() => new Date());
  const seenMatchesDiffedRef = useRef(false);
  const router = useRouter();
  // Where to send the student once signed in and onboarded (e.g. back to an award they tried to save).
  const [postAuth, setPostAuth] = useState<PostAuth | null>(null);
  const hasProfile = Boolean(profile);

  useEffect(() => {
    const updateGreeting = () => setGreeting(getKingstonGreeting());
    updateGreeting();
    const interval = window.setInterval(updateGreeting, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const parsed = parsePostAuth(window.location.search);
    // "Create a free account" from a signed-out /scholarships prompt asks for sign-up instead.
    if (parsed) { setPostAuth(parsed); setAuthMode(new URLSearchParams(window.location.search).get("auth") === "sign-up" ? "sign-up" : "sign-in"); }
    // /reset-password's "request a new link" button lands here.
    else if (new URLSearchParams(window.location.search).get("auth") === "forgot") setAuthMode("forgot");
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
    if (user) {
      // Before any device-local answers are read below, drop them if they belong to another account.
      claimLocalScholarshipData(user.id);
      loadProfile(user.id).then(setProfile);
    } else setProfile(undefined);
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
    ? { ...emptyContext, ...profile, hasProfile: true, interests: profile.interests ?? emptyContext.interests, skills: profile.skills ?? emptyContext.skills, opportunityTypes: profile.opportunityTypes ?? emptyContext.opportunityTypes }
    : emptyContext, [profile]);

  // Awards whose deadline has passed this academic year are left out of every home block.
  const openScholarships = useMemo(() => scholarships.filter((s) => awardFacts(s, today).deadline.status !== "Closed"), [today]);
  const openCatalogue = useMemo(() => catalogue.filter((award) => awardFacts(award, today).deadline.status !== "Closed"), [catalogue, today]);

  const staticEvaluated = useMemo(() => {
    const defaults = deriveStaticAnswers(context);
    return openScholarships.map((scholarship) => ({
      scholarship,
      // Manual answers win over the profile-derived default, same priority /scholarships uses.
      evaluation: scholarship.evaluate({ ...defaults[scholarship.id], ...staticAnswers[scholarship.id] }),
    })).map((item) => ({ ...item, status: item.evaluation.status }));
  }, [context, staticAnswers, openScholarships]);

  const catalogueEvaluated = useMemo(() => openCatalogue.map((award) => ({
    award,
    status: catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status,
  })), [openCatalogue, context, catalogueAnswers]);

  const matchKeys = useMemo(() => [
    ...staticEvaluated.filter((item) => item.status === "match").map((item) => `static:${item.scholarship.id}`),
    ...catalogueEvaluated.filter((item) => item.status === "match").map((item) => `catalogue:${item.award.id}`),
  ], [staticEvaluated, catalogueEvaluated]);

  const awardTitles = useMemo(() => ({
    ...Object.fromEntries(scholarships.map((scholarship) => [`static:${scholarship.id}`, scholarship.title])),
    ...Object.fromEntries(catalogue.map((award) => [`catalogue:${award.id}`, award.title])),
  } as Record<string, string>), [catalogue]);

  const quickWinAwards = useMemo(() => findQuickWins(openCatalogue, context, catalogueAnswers), [openCatalogue, context, catalogueAnswers]);

  // Only non-eligible-free awards are shaped here: rankHomeAwards drops "not-eligible" anyway,
  // and the catalogue checklist is the expensive part.
  const homeAwards = useMemo<HomeAward[]>(() => [
    ...staticEvaluated.filter((item) => item.status !== "not-eligible").map(({ scholarship, evaluation, status }) => ({
      key: `static:${scholarship.id}`,
      kind: "static" as const,
      id: scholarship.id,
      title: scholarship.title,
      section: scholarship.label,
      value: scholarship.value,
      status,
      relevance: 0,
      reasons: [evaluation.reason],
      evidence: null,
      unresolved: 0,
      href: status === "match" ? highlightHref("static", scholarship.id) : eligibilityHref("static", scholarship.id),
      sourceUrl: scholarship.sourceUrl ?? null,
    })),
    ...catalogueEvaluated.filter((item) => item.status !== "not-eligible").map(({ award, status }) => {
      const checklist = catalogueChecklist(award, context, catalogueAnswers[award.id] ?? {});
      return {
        key: `catalogue:${award.id}`,
        kind: "catalogue" as const,
        id: award.id,
        title: award.title,
        section: award.section,
        value: null,
        status,
        relevance: catalogueRelevance(award, context),
        reasons: matchReasons(checklist),
        evidence: checklist.find((item) => item.status === "met")?.evidence ?? null,
        unresolved: checklist.filter((item) => item.status !== "met").length,
        href: status === "match" ? highlightHref("catalogue", award.id) : eligibilityHref("catalogue", award.id),
        sourceUrl: award.sourceUrl,
      };
    }),
  ], [staticEvaluated, catalogueEvaluated, context, catalogueAnswers]);

  const ranked = useMemo(() => rankHomeAwards(homeAwards), [homeAwards]);
  const pick = useMemo(() => pickOfTheDay(ranked, today), [ranked, today]);
  const recommended = useMemo(() => recommendedAwards(ranked, pick?.key ?? null), [ranked, pick]);

  // Deadline candidates: saved awards (tag "Saved") union strong matches from homeAwards whose
  // deadline text is extractable (tag "Strong match"). Saved wins the dedupe; an award that's
  // both gets the combined tag instead of appearing twice.
  const deadlineCandidates = useMemo(() => {
    const deadlineTextFor = (kind: "static" | "catalogue", id: string): string | null =>
      kind === "static"
        ? (() => { const s = scholarships.find((item) => item.id === id); return s ? extractDeadline(`${s.application} ${s.requirements.join(" ")}`) : null; })()
        : (() => { const a = catalogue.find((item) => item.id === id); return a ? extractDeadline(a.details) : null; })();

    const saved = savedRefs.flatMap((ref): SavedAwardInput[] => {
      const deadlineText = deadlineTextFor(ref.kind, ref.id);
      const savedAward = ref.kind === "static" ? scholarships.find((item) => item.id === ref.id) : catalogue.find((item) => item.id === ref.id);
      const facts = savedAward ? awardFacts(savedAward, today).deadline : null;
      // Hand-verified dates (General Bursary) have no deadline text but a known date.
      const date = facts?.verified && facts.date ? facts.date : undefined;
      if ((!deadlineText && !date) || !savedAward || facts?.status === "Closed") return [];
      const title = ref.kind === "static" ? scholarships.find((s) => s.id === ref.id)?.title : catalogue.find((a) => a.id === ref.id)?.title;
      if (!title) return [];
      return [{ key: `${ref.kind}:${ref.id}`, title, deadlineText: date ? facts!.label : deadlineText!, date, href: highlightHref(ref.kind, ref.id), tag: "Saved" }];
    });
    const byKey = new Map(saved.map((item) => [item.key, item]));
    for (const award of homeAwards) {
      if (award.status !== "match") continue;
      const existing = byKey.get(award.key);
      if (existing) { existing.tag = "Saved · Strong match"; continue; }
      const deadlineText = deadlineTextFor(award.kind, award.id);
      if (!deadlineText) continue;
      byKey.set(award.key, { key: award.key, title: award.title, deadlineText, href: award.href, tag: "Strong match" });
    }
    return [...byKey.values()];
  }, [savedRefs, catalogue, homeAwards, today]);

  const deadlineRowsAll = useMemo(() => deadlineRows(deadlineCandidates, today), [deadlineCandidates, today]);
  const deadlines = deadlineRowsAll.slice(0, MAX_ROWS);
  const totalRoutes = scholarships.length + catalogue.length;

  // "One answer away" queue: snapshotted once so answering a question never reshuffles the list
  // the student is looking at. Ranked by relevance so the most-relevant award is asked first.
  const rankedQuickWins = useMemo(() => [...quickWinAwards].sort((a, b) => catalogueRelevance(b, context) - catalogueRelevance(a, context)), [quickWinAwards, context]);
  const [queue, setQueue] = useState<QuestionCard[]>([]);
  const queueSnapshotRef = useRef(false);
  useEffect(() => {
    if (catalogueStatus !== "ready" || queueSnapshotRef.current) return;
    queueSnapshotRef.current = true;
    setQueue(questionQueue(rankedQuickWins, context, catalogueAnswers));
  }, [catalogueStatus, rankedQuickWins, context, catalogueAnswers]);

  const catalogueStatusById = useMemo(() => Object.fromEntries(catalogueEvaluated.map((item) => [item.award.id, item.status])), [catalogueEvaluated]);
  const catalogueUnresolvedById = useMemo(() => Object.fromEntries(homeAwards.filter((award) => award.kind === "catalogue").map((award) => [award.id, award.unresolved])), [homeAwards]);
  const statusOf = (awardId: string) => catalogueStatusById[awardId] ?? "review";
  const unresolvedOf = (awardId: string) => catalogueUnresolvedById[awardId] ?? 0;

  // Same store /eligibility writes (see app/scholarship-check/page.tsx) — award id -> question
  // id -> value. Read fresh from storage so a concurrent /eligibility edit is never clobbered.
  const answerQuestion = (awardId: string, questionId: string, value: string) => {
    let next: Record<string, Record<string, AnswerValue>>;
    try {
      const stored = readJson<Record<string, Record<string, AnswerValue>>>(window.localStorage.getItem("qscout-scholarship-catalogue-answers"), {});
      next = { ...stored, [awardId]: { ...stored[awardId], [questionId]: value } };
      window.localStorage.setItem("qscout-scholarship-catalogue-answers", JSON.stringify(next));
    } catch {
      next = { ...catalogueAnswers, [awardId]: { ...catalogueAnswers[awardId], [questionId]: value } };
    }
    setCatalogueAnswers(next);
  };
  // Capture the diff into state BEFORE persisting the new set, and only once per load: within
  // one mount the block survives re-renders, and any reload (stray or genuine) is a fresh mount
  // that reads the set just persisted, so the block is correctly gone from then on.
  useEffect(() => {
    if (!user || !profile || catalogueStatus !== "ready" || seenMatchesDiffedRef.current) return;
    seenMatchesDiffedRef.current = true;
    const { rows, seedOnly } = newMatchRows(matchKeys, profile.seenMatchIds, awardTitles);
    setNewMatches(seedOnly ? [] : rows);
    void saveSeenMatches(user.id, matchKeys);
  }, [user, profile, catalogueStatus, matchKeys, awardTitles]);

  // Signed in with a saved profile (straight from sign-in, or after onboarding): finish the save, then go.
  useEffect(() => {
    if (!user || !profile || !postAuth) return;
    const dest = postAuth;
    setPostAuth(null);
    const go = (failed: boolean) => router.replace(failed ? `${dest.next}${dest.next.includes("?") ? "&" : "?"}saveFailed=1` : dest.next);
    if (dest.save) saveAward(user.id, dest.save.kind, dest.save.id).then(() => go(false), () => go(true));
    else go(false);
  }, [user, profile, postAuth, router]);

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
  const statusLine = catalogueStatus === "loading"
    ? "Checking today’s scholarship activity…"
    : catalogueStatus === "offline"
      ? "QScout couldn’t reach the Queen’s scholarship catalogue just now, so today’s matches aren’t shown. Reload to try again."
      : null;
  const catalogueUpdated = formatFetchedAt(catalogueFetchedAt);

  return (
    <main className={styles.page}>
      <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>
      <CardNav />

      <div className={styles.shell}>
        <MatchHero
          greeting={greeting}
          name={profile.name}
          program={profile.program}
          year={profile.year}
          status={catalogueStatus}
          strongCount={matchKeys.length}
          reviewCount={reviewCount}
          oneAwayCount={quickWinAwards.length}
          savedCount={savedRefs.length}
          totalRoutes={totalRoutes}
          catalogueUpdated={catalogueUpdated}
          newMatches={newMatches}
          hasQuestion={queue.length > 0}
        />

        {/* The tour's fourth and fifth steps point at these two wrappers, so both always render
            (a status line while the catalogue is loading or offline covers the first), otherwise
            a route into the catalogue until the home sections below the hero land here. */}
        <div className={styles.today}>
          <div className={styles.today} data-tour-step="today-pick">
            {statusLine && <p className={styles.statusLine}>{statusLine}</p>}
            {catalogueStatus !== "loading" && <>
              {pick && <TodaysPick award={pick} />}
              <OneAnswerAway
                queue={queue}
                oneAwayCount={quickWinAwards.length}
                statusOf={statusOf}
                unresolvedOf={unresolvedOf}
                onAnswer={answerQuestion}
                fallback={quickWinAwards.slice(0, 3).map((award) => ({ title: award.title, href: eligibilityHref("catalogue", award.id) }))}
              />
            </>}
          </div>
          <div className={styles.today} data-tour-step="recommended-deadlines">
            {catalogueStatus !== "loading" && <>
              <RecommendedCards awards={recommended} />
              <UpcomingDeadlines rows={deadlines} total={deadlineRowsAll.length} />
            </>}
          </div>
        </div>

        <HowItWorks totalRoutes={totalRoutes} strongCount={matchKeys.length} loading={catalogueStatus === "loading"} />
        <FinalCta strongCount={matchKeys.length} reviewCount={reviewCount} />

        <footer className={styles.footer} data-tour-step="profile-card">
          <div className={styles.footerRow}>
            <p className={styles.footerProfile}>{profile.program || "Program not set"} · Year {profile.year || "—"} · <Link className={styles.editLink} href="/settings">Edit profile →</Link></p>
            <div className={styles.footerEnd}>
              {catalogueUpdated && <p className={styles.footerMeta}>Catalogue updated {catalogueUpdated}</p>}
              <ProductTour steps={HOME_TOUR_STEPS} storageKey="qscout-tour-seen-home" seenOverride={profile.tourSeenHome ?? false} onSeenChange={() => { markTourSeen(user.id, "home"); setProfile((prev) => prev ? { ...prev, tourSeenHome: true } : prev); }} />
            </div>
          </div>
          <p className={styles.footerDisclaimer}>QScout is built for Queen’s students and isn’t affiliated with Queen’s University. Official award pages have the final word.</p>
        </footer>
      </div>
    </main>
  );
}
