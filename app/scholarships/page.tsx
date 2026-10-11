"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bookmark, CalendarPlus, Check, ChevronDown, CircleHelp, ExternalLink, TriangleAlert } from "lucide-react";
import Logo from "../components/Logo";
import { ProductTour, type TourStep } from "../components/ProductTour";
import { getSupabaseClient, loadProfile, markTourSeen, readJson } from "../lib/profile";
import { saveSignInHref } from "../lib/post-auth";
import ApplicationProgress from "../components/ApplicationProgress";
import { loadSavedAwards, saveAward, unsaveAward, type ApplicationStatus } from "../lib/saved-scholarships";
import { deadlineSortKey, extractDeadline } from "../lib/deadline";
import { amountBucketLabel, awardFacts, deadlineSoonestCompare, type AmountBucket, type AwardFacts } from "../lib/award-facts";
import { downloadDeadlineIcs } from "../lib/ics";
import { applicationType, applicationTypeLabel, howToApply, routeContext, routeGroups, type ApplicationType } from "../lib/application-guide";
import { compareHref, compareKey, MAX_COMPARE } from "../lib/compare";
import HowToApply from "../components/HowToApply";
import { deriveStaticAnswers, scholarships, staticLooksEligible, type AnswerValue, type Evaluation, type EvaluationStatus, type ScholarshipDefinition } from "../lib/scholarships-data";
import {
  catalogueEligibility,
  catalogueEvaluation,
  catalogueQuestions,
  catalogueRequirementSentences,
  emptyContext,
  findQuickWins,
  initiallyLooksEligible,
  recommendedAward,
  type CatalogueAward,
  type ScholarshipContext,
} from "../lib/catalogue-matching";
import styles from "./scholarships.module.css";

function rowStatusClass(status: EvaluationStatus, assessed: boolean) {
  if (!assessed) return "";
  return status === "match" ? styles.rowMatch : status === "review" ? styles.rowReview : styles.rowNotEligible;
}

// Only the *review* label is shortened here: statusText()'s full "Needs review: answer
// eligibility check" wrapped to two uppercase mono lines on every row. The instruction it carries
// still reaches the student through evaluation.reason and the eligibility link. The other two
// branches stay verbatim - in particular the "Doesn’t look eligible" hedge, which a keyword-based
// matcher must keep ("Treat uncertainty honestly").
function shortStatusText(status: EvaluationStatus) {
  return status === "match" ? "Strong match" : status === "review" ? "Needs review" : "Doesn’t look eligible";
}

function StatusMark({ status, assessed }: { status: EvaluationStatus; assessed: boolean }) {
  // Guests were never assessed: keep the empty column so layout is unchanged, but draw no status.
  return <span className={styles.rowMark} aria-hidden="true">
    {!assessed ? null : status === "match" ? <Check size={16} /> : status === "review" ? <TriangleAlert size={16} /> : <CircleHelp size={16} />}
  </span>;
}

type ScholarshipListItem =
  | { kind: "static"; scholarship: ScholarshipDefinition }
  | { kind: "catalogue"; award: CatalogueAward };


function eligibilityHref(kind: "static" | "catalogue", id: string) {
  return `/eligibility?kind=${kind}&id=${encodeURIComponent(id)}`;
}

const defaultAnswers = Object.fromEntries(scholarships.map((scholarship) => [scholarship.id, {}])) as Record<string, Record<string, AnswerValue>>;

function scholarshipsTourSteps(personalized: boolean): TourStep[] {
  return [
    { target: "summary", title: personalized ? "Your numbers at a glance" : "What QScout tracks", body: personalized ? "How many strong matches you have, how many still need review, and how many funding routes QScout tracks in total." : "How many funding routes QScout tracks in total. A free profile adds your own match counts." },
    { target: "tabs", title: personalized ? "Filter your matches" : "Browse and save", body: personalized ? "Recommended for you shows awards that fit your profile. Switch to All routes, Strong matches, Needs review, or Saved to narrow further." : "All routes lists every award; Saved keeps the ones you bookmark. A profile unlocks the personalized views." },
    { target: "search", title: "Search by name", body: "Looking for a specific scholarship? Search across every award in the catalogue." },
    { target: "card", title: "Reading a result", body: personalized ? "Each row shows its match status, the published evidence behind it, a bookmark to keep the award in Saved, and an eligibility check for the questions that decide whether you qualify." : "Each row shows the published value and deadline, a bookmark to keep the award in Saved, and an eligibility check for the questions that decide whether you qualify." },
  ];
}

type CompareToggle = { on: boolean; toggle: () => void };

function CompareButton({ compare }: { compare: CompareToggle }) {
  return <button type="button" className={styles.calendarButton} aria-pressed={compare.on} onClick={compare.toggle}>{compare.on ? "Selected to compare" : "Compare"}</button>;
}

function savedKey(kind: "static" | "catalogue", id: string) {
  return `${kind}:${id}`;
}

function ScholarshipCard({ compare, groups, scholarship, answers, saved, onToggleSave, calendar, facts, savedStatus, actionHint, isGlowing, isFirstCard, assessed }: { assessed: boolean; compare: CompareToggle; groups: Map<string, CatalogueAward[]>; scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; saved: boolean; onToggleSave: () => void; calendar?: boolean; facts: AwardFacts; savedStatus?: ApplicationStatus; actionHint?: "signin" | "error"; isGlowing?: boolean; isFirstCard?: boolean }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];
  const passedDeadline = facts.deadline.status === "Closed";
  const deadlineDate = calendar && facts.deadline.status === "Open" ? facts.deadline.date : null;
  const [open, setOpen] = useState(false);
  const panelId = `requirements-static-${scholarship.id}`;
  const guide = howToApply(scholarship);

  return <article id={`card-static-${scholarship.id}`} tabIndex={-1} data-tour-step={isFirstCard ? "card" : undefined} className={`${styles.row} ${rowStatusClass(evaluation.status, assessed)}${isGlowing ? ` ${styles.rowGlow}` : ""}${passedDeadline ? ` ${styles.rowClosed}` : ""}`}>
    <StatusMark status={evaluation.status} assessed={assessed} />
    <div className={styles.rowMain}>
      <p className={styles.rowSection}>{scholarship.label}</p>
      <h2 className={styles.rowTitle}>{scholarship.title}</h2>
      <p className={styles.rowSummary}>{scholarship.summary}</p>
      {assessed && <p className={styles.rowReason}>{evaluation.reason}</p>}
      {passedDeadline && <p className={styles.rowClosedNote}>Closed: the {facts.deadline.label} deadline has passed.</p>}
      {actionHint === "signin" && <p className={styles.hint}>Sign in to save scholarships. <Link href={saveSignInHref("static", scholarship.id)}>Sign in</Link></p>}
      {actionHint === "error" && <p className={`${styles.hint} ${styles.hintError}`}>Couldn&apos;t save that right now, try again.</p>}
      {savedStatus && <ApplicationProgress awardKey={savedKey("static", scholarship.id)} guide={guide} status={savedStatus} deadlineClosed={passedDeadline} />}
      <div className={styles.rowActions}>
        <button type="button" className={`${styles.expandToggle}${open ? ` ${styles.expandToggleOpen}` : ""}`} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((current) => !current)}>Requirements <ChevronDown size={14} /></button>
        {!passedDeadline && assessed && evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className={`${styles.actionLink} ${styles.actionPrimary}`} href={eligibilityHref("static", scholarship.id)}>Open eligibility check</Link>}
        {!passedDeadline && assessed && evaluation.status === "match" && <a className={styles.actionLink} href={guide.destination.url} target="_blank" rel="noreferrer">{guide.destination.label} <ExternalLink size={13} /></a>}
        {/* calendar (and therefore this button) is only ever set on the Saved tab; the date comes from awardFacts, so the verified General Bursary dates get one too. */}
        {!passedDeadline && deadlineDate && <button type="button" className={styles.calendarButton} onClick={() => downloadDeadlineIcs({ id: savedKey("static", scholarship.id), title: scholarship.title, date: deadlineDate, sourceUrl: guide.destination.url, verified: facts.deadline.verified })}><CalendarPlus size={13} />Add to calendar</button>}
        <CompareButton compare={compare} />
      </div>
      <div id={panelId} className={styles.expandPanel} data-open={open ? "true" : "false"}>
        <div>
          <details className="how-to-apply-details"><summary>How to apply: {applicationTypeLabel[guide.type]}</summary><HowToApply guide={guide} routeInfo={routeContext(scholarship, groups)} /></details>
          <ul className={styles.requirementList}>{scholarship.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>
        </div>
      </div>
    </div>
    <div className={styles.rowSide}>
      <button type="button" className={`${styles.saveToggle}${saved ? ` ${styles.saveToggleOn}` : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button>
      <p className={styles.rowValue}>{scholarship.value}</p>
      <DeadlineFact facts={facts} saved={saved} reminders={false} />
      {(passedDeadline || assessed) && <p className={styles.rowStatus}>{passedDeadline ? "Closed" : shortStatusText(evaluation.status)}</p>}
    </div>
  </article>;
}

// reminders: only catalogue awards get the one reminder email (the cron reads catalogue details only).
function DeadlineFact({ facts, saved, reminders }: { facts: AwardFacts; saved: boolean; reminders: boolean }) {
  const { deadline } = facts;
  return <div className={styles.deadlineFact}>
    <p className={`${styles.deadlineLine} ${deadline.status === "Open" ? styles.deadlineOpen : ""}`}><b>{deadline.status}</b>{deadline.label !== deadline.status && <> · {deadline.label}</>}</p>
    {deadline.others && <p className={styles.deadlineMeta}>Also {deadline.others}</p>}
    {deadline.note && <p className={styles.deadlineMeta}>{deadline.note}</p>}
    {deadline.status === "Open" && (reminders || !saved) && <p className={styles.deadlineMeta}>{reminders ? (saved ? "Saved: one reminder email ~7 days before, if on in Settings" : "Save to get one reminder email and a calendar file") : "Save to get a calendar file"}</p>}
    <p className={styles.deadlineMeta}>{facts.provenance}</p>
  </div>;
}

function eligibilityPhrase(status: EvaluationStatus) {
  return status === "match" ? "You appear eligible" : "Possibly eligible — needs more information";
}

function CatalogueCard({ compare, groups, award, context, answers, saved, onToggleSave, calendar, facts, savedStatus, actionHint, isGlowing, isFirstCard, assessed }: { assessed: boolean; compare: CompareToggle; groups: Map<string, CatalogueAward[]>; award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; saved: boolean; onToggleSave: () => void; calendar?: boolean; facts: AwardFacts; savedStatus?: ApplicationStatus; actionHint?: "signin" | "error"; isGlowing?: boolean; isFirstCard?: boolean }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const requirementSentences = catalogueRequirementSentences(award);
  const model = catalogueEligibility(award, context, answers);
  const requirements = !assessed || evaluation.status === "not-eligible" ? [] : model.requirements;
  const statusLabel = { confirmed: "Confirmed", unanswered: "Still needed", unmet: "Not met", "cannot-assess": "QScout can't check this" } as const;
  const passedDeadline = facts.deadline.status === "Closed";
  const deadlineDate = calendar && facts.deadline.status === "Open" ? facts.deadline.date : null;
  const [open, setOpen] = useState(false);
  const panelId = `requirements-catalogue-${award.id}`;
  const guide = howToApply(award);

  return <article id={`card-catalogue-${award.id}`} tabIndex={-1} data-tour-step={isFirstCard ? "card" : undefined} className={`${styles.row} ${rowStatusClass(evaluation.status, assessed)}${isGlowing ? ` ${styles.rowGlow}` : ""}${passedDeadline ? ` ${styles.rowClosed}` : ""}`}>
    <StatusMark status={evaluation.status} assessed={assessed} />
    <div className={styles.rowMain}>
      <p className={styles.rowSection}>{award.section}</p>
      <h2 className={styles.rowTitle}>{award.title}</h2>
      <p className={styles.rowSummary}>{requirementSentences.slice(0, 2).join(" ")}</p>
      {assessed && <p className={styles.rowReason}>{evaluation.reason}</p>}
      {passedDeadline && <p className={styles.rowClosedNote}>Closed: the {facts.deadline.label} deadline has passed.</p>}
      {actionHint === "signin" && <p className={styles.hint}>Sign in to save scholarships. <Link href={saveSignInHref("catalogue", award.id)}>Sign in</Link></p>}
      {actionHint === "error" && <p className={`${styles.hint} ${styles.hintError}`}>Couldn&apos;t save that right now, try again.</p>}
      {savedStatus && <ApplicationProgress awardKey={savedKey("catalogue", award.id)} guide={guide} status={savedStatus} deadlineClosed={passedDeadline} />}
      <div className={styles.rowActions}>
        <button type="button" className={`${styles.expandToggle}${open ? ` ${styles.expandToggleOpen}` : ""}`} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((current) => !current)}>Requirements <ChevronDown size={14} /></button>
        {!passedDeadline && assessed && evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className={`${styles.actionLink} ${styles.actionPrimary}`} href={eligibilityHref("catalogue", award.id)}>Open eligibility check</Link>}
        {!passedDeadline && assessed && evaluation.status === "match" && <a className={styles.actionLink} href={guide.destination.url} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={13} /></a>}
        {!passedDeadline && deadlineDate && <button type="button" className={styles.calendarButton} onClick={() => downloadDeadlineIcs({ id: savedKey("catalogue", award.id), title: award.title, date: deadlineDate, sourceUrl: award.sourceUrl })}><CalendarPlus size={13} />Add to calendar</button>}
        <CompareButton compare={compare} />
      </div>
      <div id={panelId} className={styles.expandPanel} data-open={open ? "true" : "false"}>
        <div>
          {requirements.length > 0 && <>
            <p className={styles.applyNote}><b>Eligibility:</b> {eligibilityPhrase(evaluation.status)}</p>
            <ul className={styles.checklist}>
              {requirements.map((item) => (
                <li key={item.signal} className={`${styles.checklistItem} ${item.status === "confirmed" ? styles.met : item.status === "unmet" ? styles.flagged : styles.unknown}`} aria-label={`${statusLabel[item.status]}: ${item.label}`}>
                  {item.status === "confirmed" && <Check size={14} />}
                  {item.status === "unmet" && <TriangleAlert size={14} />}
                  {(item.status === "unanswered" || item.status === "cannot-assess") && <CircleHelp size={14} />}
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          </>}
          <details className="how-to-apply-details"><summary>How to apply: {applicationTypeLabel[guide.type]}</summary><HowToApply guide={guide} routeInfo={routeContext(award, groups)} /></details>
          <p className={styles.fullText}>{award.details}</p>
        </div>
      </div>
    </div>
    <div className={styles.rowSide}>
      <button type="button" className={`${styles.saveToggle}${saved ? ` ${styles.saveToggleOn}` : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button>
      <p className={`${styles.rowValue}${facts.amount === null ? ` ${styles.rowValueMuted}` : ""}`}>{facts.amountLabel}</p>
      <DeadlineFact facts={facts} saved={saved} reminders />
      {(passedDeadline || assessed) && <p className={styles.rowStatus}>{passedDeadline ? "Closed" : shortStatusText(evaluation.status)}</p>}
      {assessed && evaluation.status !== "not-eligible" && <p className={styles.rowScore}>{model.notAssessed ? "Not assessed yet" : `${model.confirmed} of ${model.total} requirements confirmed`}</p>}
    </div>
  </article>;
}

export default function ScholarshipMatchesPage() {
  const [answers, setAnswers] = useState(defaultAnswers);
  const [chosenView, setView] = useState<"recommended" | "all" | "matches" | "review" | "saved">("recommended");
  const [catalogue, setCatalogue] = useState<CatalogueAward[]>([]);
  const [catalogueAnswers, setCatalogueAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  const [context, setContext] = useState<ScholarshipContext>(emptyContext);
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [catalogueFetchedAt, setCatalogueFetchedAt] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"match" | "deadline">("match");
  const [typeFilter, setTypeFilter] = useState<"any" | ApplicationType>("any");
  const [amountFilter, setAmountFilter] = useState<"any" | AmountBucket>("any");
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [tourSeenScholarships, setTourSeenScholarships] = useState<boolean | null>(null); // null = signed out, or account flag not yet loaded
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [savedStatus, setSavedStatus] = useState<Record<string, ApplicationStatus>>({});
  const [actionHint, setActionHint] = useState<{ key: string; type: "signin" | "error" } | null>(null);
  const [highlightTarget, setHighlightTarget] = useState<{ id: string; kind: "static" | "catalogue" } | null>(null);
  const [glowingId, setGlowingId] = useState<string | null>(null);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const [compareKeys, setCompareKeys] = useState<string[]>([]);
  const [compareHint, setCompareHint] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true); // closed by default on <=640px only; the summary is hidden above that
  const manualStaticAnswersRef = useRef<Record<string, Record<string, AnswerValue>>>({});
  // Read in the render body, not an effect: ProductTour's own auto-start effect runs before the
  // effect below that parses this param into state, so the decision has to be ready at mount time.
  // A chat-assistant deep link is already scrolling, focusing and glow-highlighting one card --
  // auto-opening the tour on top of that would lock scroll, dim the page, break the focus trap
  // (the highlighted card is outside the tooltip), and expire the glow before the tour ends.
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width:640px)");
    const sync = () => setFiltersOpen(!query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const hasHighlightParam = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("highlight");

  useEffect(() => {
    const specific = readJson<Record<string, Record<string, AnswerValue>>>(window.localStorage.getItem("qscout-scholarship-specific-answers"), {});
    manualStaticAnswersRef.current = specific;
    setAnswers((current) => ({ ...current, ...specific }));
    setCatalogueAnswers(readJson<Record<string, Record<string, AnswerValue>>>(window.localStorage.getItem("qscout-scholarship-catalogue-answers"), {}));
  }, []);

  useEffect(() => {
    // Fills only fields the student hasn't manually answered — deriveStaticAnswers'
    // defaults are always laid down first, then the real manual-save snapshot
    // (captured once above, not the live `answers` state) overrides them. This
    // matters because `context` starts at emptyContext's defaults and then
    // updates again once the real profile loads asynchronously: merging under
    // the live `answers` state would let a stale first-pass default block the
    // real second pass from ever correcting it, since both would look "already
    // answered" to a naive blank-check.
    const defaults = deriveStaticAnswers(context);
    setAnswers((current) => {
      const next = { ...current };
      for (const [scholarshipId, fields] of Object.entries(defaults)) {
        next[scholarshipId] = { ...fields, ...manualStaticAnswersRef.current[scholarshipId] };
      }
      return next;
    });
  }, [context]);

  useEffect(() => {
    const storedProfile = window.sessionStorage.getItem("qscout-scholarship-profile");
    if (storedProfile) {
      try {
        const profile = JSON.parse(storedProfile) as Partial<ScholarshipContext>;
        setContext((current) => ({ ...current, ...profile, hasProfile: true, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
      } catch { /* use the general answers */ }
    }
    fetch("/api/scholarships").then((response) => { if (!response.ok) throw new Error("Catalogue unavailable"); return response.json() as Promise<{ scholarships: CatalogueAward[]; fetchedAt: string }>; }).then((data) => { setCatalogue(data.scholarships); setCatalogueFetchedAt(data.fetchedAt); setCatalogueStatus("ready"); }).catch(() => setCatalogueStatus("offline"));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSaveFailed(params.has("saveFailed"));
    const highlightId = params.get("highlight");
    const highlightKind = params.get("highlightKind");
    if (highlightId && (highlightKind === "static" || highlightKind === "catalogue")) {
      setHighlightTarget({ id: highlightId, kind: highlightKind });
      setView("all");
      return;
    }
    const requestedView = params.get("view");
    if (requestedView === "all" || requestedView === "matches" || requestedView === "review" || requestedView === "recommended" || requestedView === "saved") setView(requestedView);
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) { setAuthChecked(true); return; }
    supabase.auth.getUser().then(({ data }) => { setUserId(data.user?.id ?? null); setAuthChecked(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id ?? null));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) { setSavedKeys(new Set()); return; }
    loadSavedAwards(userId).then((rows) => {
      setSavedKeys(new Set(rows.map((row) => savedKey(row.kind, row.id))));
      setSavedStatus(Object.fromEntries(rows.map((row) => [savedKey(row.kind, row.id), row.status])));
    });
  }, [userId]);

  useEffect(() => {
    if (!userId) { setTourSeenScholarships(null); return; }
    loadProfile(userId).then((profile) => {
      if (!profile) return;
      setContext((current) => ({ ...current, ...profile, hasProfile: true, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
      setTourSeenScholarships(profile.tourSeenScholarships ?? false);
      try { window.sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify(profile)); } catch { /* keep in-memory context only */ }
    });
  }, [userId]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === "qscout-scholarship-specific-answers") {
        try { setAnswers((current) => ({ ...current, ...(JSON.parse(event.newValue ?? "{}") as Record<string, Record<string, AnswerValue>>)})); } catch { /* keep the current answers */ }
      }
      if (event.key === "qscout-scholarship-catalogue-answers") {
        try { setCatalogueAnswers(JSON.parse(event.newValue ?? "{}") as Record<string, Record<string, AnswerValue>>); } catch { /* keep the current answers */ }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Without a real profile nothing was assessed: no personalized tab, no match counts, All routes by default.
  const personalized = context.hasProfile === true;
  const view = !personalized && (chosenView === "recommended" || chosenView === "matches" || chosenView === "review") ? "all" : chosenView;
  const evaluations = useMemo(() => Object.fromEntries(scholarships.map((scholarship) => [scholarship.id, scholarship.evaluate(answers[scholarship.id] ?? {})])) as Record<string, Evaluation>, [answers]);
  const matches = scholarships.filter((scholarship) => evaluations[scholarship.id].status === "match");
  const reviewCount = scholarships.filter((scholarship) => evaluations[scholarship.id].status === "review").length;
  const normalizedSearch = search.trim().toLowerCase();
  const today = new Date();
  const passesFilters = (award: ScholarshipDefinition | CatalogueAward) => (typeFilter === "any" || applicationType(award) === typeFilter) && (amountFilter === "any" || awardFacts(award, today).amountBucket === amountFilter);
  const visibleScholarships = scholarships.filter((scholarship) => {
    const matchesSearch = normalizedSearch.length === 0 || `${scholarship.title} ${scholarship.label} ${scholarship.summary} ${scholarship.requirements.join(" ")}`.toLowerCase().includes(normalizedSearch);
    const status = evaluations[scholarship.id].status;
    const matchesView = view === "saved" ? savedKeys.has(savedKey("static", scholarship.id)) : normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? status !== "not-eligible" : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView && passesFilters(scholarship);
  });
  const visibleCatalogue = catalogue.filter((award) => {
    const matchesSearch = normalizedSearch.length === 0 || `${award.title} ${award.section} ${award.details}`.toLowerCase().includes(normalizedSearch);
    const status = catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status;
    const matchesView = view === "saved" ? savedKeys.has(savedKey("catalogue", award.id)) : normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? recommendedAward(award, context) : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView && passesFilters(award);
  });
  const catalogueMatches = catalogue.filter((award) => catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status === "match").length;
  const catalogueReviews = catalogue.filter((award) => catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status === "review").length;
  const recommendedCount = catalogue.filter((award) => recommendedAward(award, context)).length + scholarships.filter((scholarship) => evaluations[scholarship.id].status !== "not-eligible").length;
  const totalMatches = matches.length + catalogueMatches;
  const totalReviews = reviewCount + catalogueReviews;
  const totalRoutes = scholarships.length + catalogue.length;
  const itemDeadlineText = (item: ScholarshipListItem) => extractDeadline(item.kind === "static" ? `${item.scholarship.application} ${item.scholarship.requirements.join(" ")}` : item.award.details);
  const itemFacts = (item: ScholarshipListItem) => awardFacts(item.kind === "static" ? item.scholarship : item.award, today);
  const titleOf = (item: ScholarshipListItem) => item.kind === "static" ? item.scholarship.title : item.award.title;
  const orderedCards: ScholarshipListItem[] = [
    ...visibleScholarships.map((scholarship) => ({ kind: "static" as const, scholarship })),
    ...visibleCatalogue.map((award) => ({ kind: "catalogue" as const, award })),
  ].sort((left, right) => {
    const leftStatus = left.kind === "static" ? evaluations[left.scholarship.id].status : catalogueEvaluation(left.award, context, catalogueAnswers[left.award.id] ?? {}).status;
    const rightStatus = right.kind === "static" ? evaluations[right.scholarship.id].status : catalogueEvaluation(right.award, context, catalogueAnswers[right.award.id] ?? {}).status;
    const priority = (status: EvaluationStatus) => !personalized ? 0 : status === "match" ? 0 : status === "review" ? 1 : 2;
    const leftFacts = itemFacts(left).deadline;
    const rightFacts = itemFacts(right).deadline;
    if (sort === "deadline") return deadlineSoonestCompare(leftFacts, rightFacts) || priority(leftStatus) - priority(rightStatus);
    const closedDiff = Number(leftFacts.status === "Closed") - Number(rightFacts.status === "Closed");
    if (closedDiff !== 0) return closedDiff;
    if (view === "saved") {
      const deadlineDiff = deadlineSortKey(itemDeadlineText(left)) - deadlineSortKey(itemDeadlineText(right));
      return deadlineDiff !== 0 ? deadlineDiff : priority(leftStatus) - priority(rightStatus);
    }
    return priority(leftStatus) - priority(rightStatus) || (personalized ? 0 : titleOf(left).localeCompare(titleOf(right)));
  });
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(orderedCards.length / pageSize));
  const activePage = Math.min(page, pageCount);
  const paginatedCards = orderedCards.slice((activePage - 1) * pageSize, activePage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [view, search, sort, typeFilter, amountFilter, catalogue.length]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [view, page]);

  useEffect(() => {
    if (!highlightTarget) return;
    const index = orderedCards.findIndex((item) =>
      item.kind === highlightTarget.kind &&
      (item.kind === "static" ? item.scholarship.id : item.award.id) === highlightTarget.id
    );
    if (index === -1) return;
    setPage(Math.floor(index / pageSize) + 1);
  }, [highlightTarget, orderedCards]);

  useEffect(() => {
    if (!highlightTarget) return;
    const cardId = `card-${highlightTarget.kind}-${highlightTarget.id}`;
    const node = document.getElementById(cardId);
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    node.focus({ preventScroll: true });
    setGlowingId(cardId);
    setHighlightTarget(null);
  }, [highlightTarget, activePage, paginatedCards]);

  useEffect(() => {
    if (!glowingId) return;
    const timeout = setTimeout(() => setGlowingId(null), 4000);
    return () => clearTimeout(timeout);
  }, [glowingId]);

  const toggleSave = (kind: "static" | "catalogue", id: string) => {
    const key = savedKey(kind, id);
    if (!userId) { setActionHint({ key, type: "signin" }); return; }
    setActionHint(null);
    const wasSaved = savedKeys.has(key);
    setSavedKeys((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(key); else next.add(key);
      return next;
    });
    const action = wasSaved ? unsaveAward(userId, kind, id) : saveAward(userId, kind, id);
    action.catch(() => {
      setSavedKeys((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(key); else next.delete(key);
        return next;
      });
      setActionHint({ key, type: "error" });
    });
  };

  const toggleCompare = (kind: "static" | "catalogue", id: string) => {
    const key = compareKey(kind, id);
    if (!compareKeys.includes(key) && compareKeys.length >= MAX_COMPARE) { setCompareHint(true); return; }
    setCompareHint(false);
    setCompareKeys((current) => current.includes(key) ? current.filter((k) => k !== key) : [...current, key]);
  };

  const activeFilters = Number(sort !== "match") + Number(typeFilter !== "any") + Number(amountFilter !== "any");
  const groups = useMemo(() => routeGroups(catalogue), [catalogue]);
  const quickWins = useMemo(() => findQuickWins(catalogue, context, catalogueAnswers), [catalogue, context, catalogueAnswers]);
  const tourReady = authChecked && (!userId || tourSeenScholarships !== null);

  return <main className={styles.page}>
    <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>
    <div className={styles.topBar}>
      <Link className={styles.backLink} href="/"><ArrowLeft size={16} />Back to QScout</Link>
      <Link className={styles.mark} href="/" aria-label="QScout home"><Logo /></Link>
    </div>

    <header className={styles.masthead}>
      <h1 className={styles.title}>Find funding that fits</h1>
      <p className={styles.lede}>QScout asks different questions for every scholarship, then explains which requirements you meet, which need review, and what to prepare next.</p>
      <p className={styles.tally} data-tour-step="summary">
        {personalized && <><span><span className={styles.tallyNum}>{totalMatches}</span> strong {totalMatches === 1 ? "match" : "matches"}</span>
        <span className={styles.tallySep}>·</span>
        <span><span className={styles.tallyNum}>{totalReviews}</span> to review</span>
        <span className={styles.tallySep}>·</span></>}
        <span><span className={styles.tallyNum}>{totalRoutes}</span> funding routes</span>
      </p>
      <ProductTour steps={scholarshipsTourSteps(personalized)} storageKey="qscout-tour-seen-scholarships" autoStart={!hasHighlightParam && tourReady} seenOverride={tourSeenScholarships ?? undefined} onSeenChange={() => { if (userId) { markTourSeen(userId, "scholarships"); setTourSeenScholarships(true); } }} />
    </header>

    <div className={styles.body}>
      <div className={styles.rail}>
        <input className={styles.searchInput} aria-label="Search scholarships" placeholder="Search awards" data-tour-step="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        <details className={styles.filterDetails} open={filtersOpen} onToggle={(event) => setFiltersOpen(event.currentTarget.open)}>
        <summary>Filters &amp; sort{activeFilters > 0 ? ` (${activeFilters})` : ""}</summary>
        <div className={styles.controls}>
          <label>Sort<select value={sort} onChange={(event) => setSort(event.target.value as "match" | "deadline")}><option value="match">{personalized ? "Best match" : "A to Z"}</option><option value="deadline">Deadline soonest</option></select></label>
          <label>How to apply<select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as "any" | ApplicationType)}><option value="any">Any</option>{(Object.keys(applicationTypeLabel) as ApplicationType[]).map((type) => <option key={type} value={type}>{applicationTypeLabel[type]}</option>)}</select></label>
          <label>Amount<select value={amountFilter} onChange={(event) => setAmountFilter(event.target.value as "any" | AmountBucket)}><option value="any">Any</option>{(Object.keys(amountBucketLabel) as AmountBucket[]).map((bucket) => <option key={bucket} value={bucket}>{amountBucketLabel[bucket]}</option>)}</select></label>
        </div>
        </details>
        <nav className={styles.filterList} aria-label="Filter scholarships" data-tour-step="tabs">
          {([["recommended", "Recommended for you", recommendedCount], ["all", "All routes", totalRoutes], ["matches", "Strong matches", totalMatches], ["review", "Needs review", totalReviews], ["saved", "Saved", savedKeys.size]] as const).filter(([key]) => personalized || key === "all" || key === "saved").map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={view === key} className={`${styles.filterItem}${view === key ? ` ${styles.filterItemActive}` : ""}`} onClick={() => setView(key)}>
              {label}<span className={styles.filterCount}>{count}</span>
            </button>
          ))}
        </nav>
        <div className={styles.railNote}>
          <p className={styles.railNoteTitle}>Queen&apos;s scholarship catalogue</p>
          <p>{catalogueStatus === "loading" ? "Loading every listed award…" : catalogueStatus === "ready" ? `${catalogue.length} awards loaded from the published catalogue${catalogueFetchedAt ? ` · Catalogue fetched ${new Date(catalogueFetchedAt).toLocaleDateString()}` : ""}` : "The live catalogue is unavailable; showing the core routes."}</p>
        </div>
      </div>

      <div>
        {authChecked && !personalized && <div className={styles.notice}>
          <span className={styles.noticeText}>{userId ? "Finish your profile to see which scholarships fit you. You can browse every award without one." : "Create a free profile to see which scholarships fit you. You can browse every award without one."}</span>
          <Link href="/">{userId ? "Finish your profile" : "Create a free profile"}</Link>
        </div>}
        {saveFailed && <div className={styles.notice} role="status"><span className={styles.noticeText}>Couldn&apos;t save that award after sign-in. Tap its bookmark to try again.</span></div>}
        {personalized && userId && quickWins.length > 0 && !nudgeDismissed && <div className={styles.notice}>
          <span className={styles.noticeText}>{quickWins.length} {quickWins.length === 1 ? "award is" : "awards are"} close to being a match — open its eligibility check to find out.</span>
          <details className={styles.noticeList}><summary>Show best matches <ChevronDown size={14} /></summary><ul>{quickWins.slice(0, 5).map((award) => <li key={award.id}><Link href={eligibilityHref("catalogue", award.id)}>{award.title}</Link></li>)}</ul></details>
          <button type="button" className={styles.noticeDismiss} onClick={() => setNudgeDismissed(true)}>Dismiss</button>
        </div>}

        <section aria-label="Scholarship results">
          <div className={styles.ledger} key={`${view}-${activePage}`}>{paginatedCards.map((item, index) => {
            const facts = itemFacts(item);
            return item.kind === "static"
              ? <ScholarshipCard compare={{ on: compareKeys.includes(compareKey("static", item.scholarship.id)), toggle: () => toggleCompare("static", item.scholarship.id) }} groups={groups} key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} calendar={view === "saved"} facts={facts} savedStatus={view === "saved" ? savedStatus[savedKey("static", item.scholarship.id)] ?? "not-started" : undefined} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-static-${item.scholarship.id}`} isFirstCard={index === 0} assessed={personalized} />
              : <CatalogueCard compare={{ on: compareKeys.includes(compareKey("catalogue", item.award.id)), toggle: () => toggleCompare("catalogue", item.award.id) }} groups={groups} key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} calendar={view === "saved"} facts={facts} savedStatus={view === "saved" ? savedStatus[savedKey("catalogue", item.award.id)] ?? "not-started" : undefined} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-catalogue-${item.award.id}`} isFirstCard={index === 0} assessed={personalized} />;
          })}</div>

          {orderedCards.length > 0 && pageCount > 1 && <nav className={styles.pagination} aria-label="Scholarship pages">
            <span className={styles.pageInfo}>Showing {(activePage - 1) * pageSize + 1}–{Math.min(activePage * pageSize, orderedCards.length)} of {orderedCards.length}</span>
            <button type="button" className={styles.pageButton} disabled={activePage === 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
            <button type="button" className={styles.pageButton} disabled={activePage === pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button>
          </nav>}
        </section>

        {orderedCards.length === 0 && <div className={styles.empty}>
          <CircleHelp size={20} />
          <h2 className={styles.emptyTitle}>{view === "saved" ? "No saved scholarships yet" : "No routes in this view"}</h2>
          <p>{view === "saved" ? "Tap the bookmark icon on any scholarship to save it here." : "Complete more scholarship-specific questions or adjust your search."}</p>
        </div>}

        {view === "saved" && [...savedKeys].filter((key) => {
          const [kind, id] = key.split(":");
          if (kind === "static") return !scholarships.some((scholarship) => scholarship.id === id);
          return catalogueStatus === "ready" && catalogue.length > 0 && !catalogue.some((award) => award.id === id);
        }).map((key) => {
          const [kind, id] = key.split(":") as ["static" | "catalogue", string];
          return <div key={key} className={styles.unresolved}><p>QScout couldn&apos;t find this saved award ({id}) in today&apos;s catalogue. It may have been renamed or is temporarily unavailable.</p><button type="button" onClick={() => toggleSave(kind, id)}>Remove from saved</button></div>;
        })}

        <div className={styles.footer}>
          <Link className={`${styles.actionLink} ${styles.actionPrimary}`} href="/scholarship">Edit general answers</Link>
        </div>
      </div>
    </div>

    {compareKeys.length > 0 && <div className={styles.compareBar} role="region" aria-label="Compare awards">
      <span role="status">{compareHint ? `You can compare up to ${MAX_COMPARE} awards. Remove one first.` : `${compareKeys.length} selected${compareKeys.length < 2 ? ". Pick one more to compare." : ""}`}</span>
      {compareKeys.length >= 2 ? <Link className={styles.compareGo} href={compareHref(compareKeys)}>Compare ({compareKeys.length})</Link> : <span className={styles.compareGo} aria-disabled="true">Compare ({compareKeys.length})</span>}
      <button type="button" onClick={() => { setCompareKeys([]); setCompareHint(false); }}>Clear</button>
    </div>}

    <p className={styles.disclaimer}>QScout&apos;s eligibility summaries help you decide where to spend your time. Requirements, deadlines, and award amounts can change, so QScout labels anything that needs a final confirmation before you submit.</p>
  </main>;
}
