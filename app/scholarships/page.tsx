"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Bookmark, ChevronDown, CircleHelp, ExternalLink, X } from "lucide-react";
import Logo from "../components/Logo";
import { ProductTour, type TourStep } from "../components/ProductTour";
import { getSupabaseClient, loadProfile, markTourSeen, readJson } from "../lib/profile";
import { downloadDeadlineIcs } from "../lib/ics";
import { detailSignInHref, saveSignInHref } from "../lib/post-auth";
import ApplicationProgress from "../components/ApplicationProgress";
import HowToApply from "../components/HowToApply";
import RequirementGroups from "../components/RequirementGroups";
import { loadSavedAwards, saveAward, unsaveAward, type ApplicationStatus } from "../lib/saved-scholarships";
import { deadlineSortKey, extractDeadline } from "../lib/deadline";
import { awardFacts, deadlineSoonestCompare, type AwardFacts } from "../lib/award-facts";
import { applicationTypeLabel, howToApply, routeContext, routeGroups } from "../lib/application-guide";
import { compareHref, compareKey as savedKey, MAX_COMPARE } from "../lib/compare";
import { awardHref, catalogueAudience, listStateHref, parseAwardParam, parseListState, type ListView } from "../lib/award-route";
import AwardDetail from "./AwardDetail";
import { deriveStaticAnswers, isResolvedFromProfile, scholarships, staticProfileDefaults, type AnswerValue, type Evaluation, type EvaluationStatus, type ScholarshipDefinition } from "../lib/scholarships-data";
import {
  catalogueEligibility,
  catalogueEvaluation,
  catalogueProfileDefaults,
  catalogueQuestions,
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

// Eligibility only; availability (Open/Closed/Date unconfirmed) is shown separately in the meta line.
function rowStatusText(status: EvaluationStatus, assessed: boolean) {
  if (!assessed) return "Not assessed";
  return status === "match" ? "Strong match" : status === "review" ? "Needs review" : "Doesn’t look eligible";
}

function deadlineText({ deadline }: AwardFacts) {
  return deadline.date ? `${deadline.date.toLocaleDateString("en-CA", { month: "short", day: "numeric" })}, ${deadline.status}` : deadline.status;
}

type ScholarshipListItem =
  | { kind: "static"; scholarship: ScholarshipDefinition }
  | { kind: "catalogue"; award: CatalogueAward };


const officialScholarshipsUrl = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";

// /eligibility's back link reads this (once) to return with history.back(), keeping list state and ?award=.
function rememberListReturn(event: MouseEvent<HTMLAnchorElement>) {
  const to = event.currentTarget.getAttribute("href");
  try { window.sessionStorage.setItem("qscout-eligibility-return", JSON.stringify({ from: window.location.pathname + window.location.search, to })); } catch { /* back link falls back to /scholarships */ }
}

function eligibilityHref(kind: "static" | "catalogue", id: string) {
  return `/eligibility?kind=${kind}&id=${encodeURIComponent(id)}`;
}

const defaultAnswers = Object.fromEntries(scholarships.map((scholarship) => [scholarship.id, {}])) as Record<string, Record<string, AnswerValue>>;

function scholarshipsTourSteps(personalized: boolean, signedIn: boolean): TourStep[] {
  return [
    { target: "summary", title: personalized ? "Your numbers at a glance" : "What QScout tracks", body: personalized ? "How many strong matches you have, how many still need review, and how many funding routes QScout tracks in total." : "How many funding routes QScout tracks in total. A free profile adds your own match counts." },
    { target: "tabs", title: personalized ? "Filter your matches" : "Browse and save", body: personalized ? "Recommended for you shows awards that fit your profile. Switch to All routes, Strong matches, Needs review, or Saved to narrow further." : "All routes lists every award; Saved keeps the ones you bookmark. A profile unlocks the personalized views." },
    { target: "search", title: "Search by name", body: "Looking for a specific scholarship? Search across every award in the catalogue." },
    { target: "card", title: "Reading a result", body: personalized ? "Each row shows the value, the deadline, and your match status. The bookmark keeps an award in Saved." : "Each row shows the published value and deadline. The bookmark keeps an award in Saved." },
    { target: "view-details", title: "Open the details", body: personalized ? "View details shows the award's full description, which requirements you meet, and how to apply, with a link to check your eligibility." : signedIn ? "View details shows the award's full description, its requirements, and how to apply." : "Sign in to open an award's details: its full description, requirements, and how to apply." },
  ];
}

function detailTourSteps(personalized: boolean, signedIn: boolean): TourStep[] {
  return [
    { target: "detail-overview", title: "The basics", body: "Who the award is for, the amount, the deadline, and whether you have to apply. Open About this award for the full published description." },
    { target: "detail-qualify", title: "Do I qualify?", body: personalized ? "Your match status and why. Requirements are split into what you meet, what still needs an answer, and what you don't meet, each with the published wording behind it." : "The published requirements for this award. A free profile shows which ones you meet." },
    { target: "detail-check", title: "Answer what's left", body: "Check eligibility asks only the questions your profile can't answer, then tells you whether this award looks like a fit." },
    { target: "detail-apply", title: "How to apply", body: "The published steps, documents, and deadline, plus the official page to confirm everything before you apply." },
    { target: "detail-save", title: "Save it for later", body: signedIn ? "Save keeps this award in your Saved tab and on your tracker." : "Sign in to save this award to your Saved tab and tracker." },
  ];
}

// Signed-out "View details": a native modal <dialog> (focus trap, Escape, inert background) asking
// the visitor to sign in; both links return to the award with its panel open.
function DetailSignInPrompt({ kind, id, title, onClose }: { kind: "static" | "catalogue"; id: string; title: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  return <dialog ref={ref} className={styles.signInPrompt} aria-labelledby="signin-prompt-title" onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) ref.current?.close(); }}>
    <button type="button" className={styles.signInPromptClose} onClick={() => ref.current?.close()} aria-label="Close"><X size={18} /></button>
    <h2 id="signin-prompt-title" className={styles.signInPromptTitle}>Sign in to see the details</h2>
    <p className={styles.detailText}>Create a free account or sign in to see the full details for <b>{title}</b>: its requirements, whether you qualify, and how to apply.</p>
    <div className={styles.signInPromptActions}>
      <Link className={styles.detailCta} href={detailSignInHref(kind, id, true)}>Create a free account</Link>
      <Link className={styles.pageButton} href={detailSignInHref(kind, id)}>Sign in</Link>
    </div>
  </dialog>;
}

function SaveButton({ saved, title, onClick }: { saved: boolean; title: string; onClick: () => void }) {
  return <button type="button" className={`${styles.saveToggle}${saved ? ` ${styles.saveToggleOn}` : ""}`} onClick={onClick} aria-pressed={saved} aria-label={saved ? `Remove ${title} from saved` : `Save ${title}`}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button>;
}

// Visual " · " for sighted users, a spoken ", " so screen readers don't run the facts together.
const MetaSep = () => <><span aria-hidden="true"> · </span><span className={styles.srOnly}>, </span></>;

function AwardRow({ kind, id, title, audience, facts, status, assessed, saved, selected, onToggleSave, onView, note, compare, isGlowing, isFirstCard }: { kind: "static" | "catalogue"; id: string; title: string; audience: string | null; facts: AwardFacts; status: EvaluationStatus; assessed: boolean; saved: boolean; selected: boolean; onToggleSave: () => void; onView: () => void; note?: ReactNode; compare?: { checked: boolean; onChange: () => void }; isGlowing?: boolean; isFirstCard?: boolean }) {
  const key = savedKey(kind, id);
  return <article id={`card-${kind}-${id}`} tabIndex={-1} data-tour-step={isFirstCard ? "card" : undefined} className={`${styles.row} ${rowStatusClass(status, assessed)}${selected ? ` ${styles.rowSelected}` : ""}${isGlowing ? ` ${styles.rowGlow}` : ""}${facts.deadline.status === "Closed" ? ` ${styles.rowClosed}` : ""}`}>
    <div className={styles.rowMain}>
      <h2 className={styles.rowTitle}>{title}</h2>
      {audience && <p className={styles.rowSummary}>{audience}</p>}
      <p className={styles.rowMeta}>
        <span className={facts.amount === null && kind === "catalogue" ? styles.rowValueMuted : styles.rowValue}>{facts.amountLabel}</span>
        <MetaSep />
        <span className={facts.deadline.status === "Open" ? styles.deadlineOpen : undefined}>{deadlineText(facts)}</span>
        <MetaSep />
        <span className={styles.rowStatus}>{rowStatusText(status, assessed)}</span>
      </p>
      <div role="status">{note}</div>
    </div>
    <div className={styles.rowSide}>
      {compare && <label className={styles.compareCheck}><input type="checkbox" checked={compare.checked} onChange={compare.onChange} aria-label={`Compare ${title}`} /><span aria-hidden="true">Compare</span></label>}
      <SaveButton saved={saved} title={title} onClick={onToggleSave} />
      <button type="button" id={`view-${key}`} className={styles.viewButton} data-tour-step={isFirstCard ? "view-details" : undefined} onClick={onView} aria-label={`View details: ${title}`}>View details</button>
    </div>
  </article>;
}

export default function ScholarshipMatchesPage() {
  const [answers, setAnswers] = useState(defaultAnswers);
  const [chosenView, setChosenView] = useState<ListView>("recommended");
  const [catalogue, setCatalogue] = useState<CatalogueAward[]>([]);
  const [catalogueAnswers, setCatalogueAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  const [context, setContext] = useState<ScholarshipContext>(emptyContext);
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [catalogueFetchedAt, setCatalogueFetchedAt] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"match" | "deadline">("match");
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState<string | null>(null);
  const [signInPrompt, setSignInPrompt] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const guest = authChecked && !userId;
  const [tourSeenScholarships, setTourSeenScholarships] = useState<boolean | null>(null); // null = signed out, or account flag not yet loaded
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [savedStatus, setSavedStatus] = useState<Record<string, ApplicationStatus>>({});
  // One confirmation at a time, shown beside whichever control (row or panel) triggered it.
  const [saveNote, setSaveNote] = useState<{ key: string; origin: "row" | "panel"; type: "saved" | "removed" | "signin" | "error" } | null>(null);
  const [remindersOn, setRemindersOn] = useState<boolean | null>(null); // null until a real profile row loads
  const [compareMode, setCompareMode] = useState(false);
  const [highlightTarget, setHighlightTarget] = useState<{ id: string; kind: "static" | "catalogue" } | null>(null);
  const [glowingId, setGlowingId] = useState<string | null>(null);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const [compareKeys, setCompareKeys] = useState<string[]>([]);
  const [compareHint, setCompareHint] = useState(0); // count of refusals, so repeated ones re-announce
  // The `?award=` param mirrored into state: set directly when QScout pushes/replaces it, and re-read
  // on popstate so the browser's Back/Forward open and close the panel.
  const [awardParam, setAwardParam] = useState<string | null>(null);
  // Lazy init so a direct mobile link never flashes the desktop aside (the panel isn't server-rendered: awardParam starts null).
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 900px)").matches);
  const openedInAppRef = useRef(false);
  const lastAwardRef = useRef<string | null>(null);
  const manualStaticAnswersRef = useRef<Record<string, Record<string, AnswerValue>>>({});
  // The same snapshot as state, for render (the detail panel's eligibility progress).
  const [manualStaticAnswers, setManualStaticAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  // Read in the render body, not an effect: ProductTour's own auto-start effect runs before the
  // effect below that parses this param into state, so the decision has to be ready at mount time.
  // A chat-assistant deep link is already scrolling, focusing and glow-highlighting one card --
  // auto-opening the tour on top of that would lock scroll, dim the page, break the focus trap
  // (the highlighted card is outside the tooltip), and expire the glow before the tour ends.
  // Snapshotted once: the URL changes later (award/list params), and the tour must not auto-start mid-visit.
  const [entrySearch] = useState(() => typeof window === "undefined" ? "" : window.location.search);
  const hasHighlightParam = new URLSearchParams(entrySearch).has("highlight");
  const hasAwardParam = new URLSearchParams(entrySearch).has("award");
  const [saveFailed, setSaveFailed] = useState(false);
  // List state is mirrored into the URL (replaceState) only after it was read from the URL on mount.
  const [listLoaded, setListLoaded] = useState(false);
  const [urlTick, setUrlTick] = useState(0); // bumped on popstate so the restored URL gets the live list state
  const resultsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const specific = readJson<Record<string, Record<string, AnswerValue>>>(window.localStorage.getItem("qscout-scholarship-specific-answers"), {});
    manualStaticAnswersRef.current = specific;
    setManualStaticAnswers(specific);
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
    setAwardParam(params.get("award"));
    setListLoaded(true);
    const highlightId = params.get("highlight");
    const highlightKind = params.get("highlightKind");
    if (highlightId && (highlightKind === "static" || highlightKind === "catalogue")) {
      setHighlightTarget({ id: highlightId, kind: highlightKind });
      setChosenView("all");
      return;
    }
    const list = parseListState(params);
    setChosenView(list.view);
    setSearch(list.q);
    setSort(list.sort);
    setPage(list.page);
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
    setRemindersOn(null);
    if (!userId) { setTourSeenScholarships(null); return; }
    loadProfile(userId).then((profile) => {
      if (!profile) return;
      setContext((current) => ({ ...current, ...profile, hasProfile: true, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
      setTourSeenScholarships(profile.tourSeenScholarships ?? false);
      setRemindersOn(profile.deadlineRemindersEnabled ?? true);
      try { window.sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify(profile)); } catch { /* keep in-memory context only */ }
    });
  }, [userId]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === "qscout-scholarship-specific-answers") {
        try {
          const specific = JSON.parse(event.newValue ?? "{}") as Record<string, Record<string, AnswerValue>>;
          manualStaticAnswersRef.current = specific;
          setManualStaticAnswers(specific);
          setAnswers((current) => ({ ...current, ...specific }));
        } catch { /* keep the current answers */ }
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
  const visibleScholarships = scholarships.filter((scholarship) => {
    const matchesSearch = normalizedSearch.length === 0 || `${scholarship.title} ${scholarship.label} ${scholarship.summary} ${scholarship.requirements.join(" ")}`.toLowerCase().includes(normalizedSearch);
    const status = evaluations[scholarship.id].status;
    const matchesView = view === "saved" ? savedKeys.has(savedKey("static", scholarship.id)) : normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? status !== "not-eligible" : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView;
  });
  const visibleCatalogue = catalogue.filter((award) => {
    const matchesSearch = normalizedSearch.length === 0 || `${award.title} ${award.section} ${award.details}`.toLowerCase().includes(normalizedSearch);
    const status = catalogueEvaluation(award, context, catalogueAnswers[award.id] ?? {}).status;
    const matchesView = view === "saved" ? savedKeys.has(savedKey("catalogue", award.id)) : normalizedSearch.length > 0 || view === "all" || (view === "recommended" ? recommendedAward(award, context) : view === "matches" ? status === "match" : status === "review");
    return matchesSearch && matchesView;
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
  const statusOf = (item: ScholarshipListItem) => item.kind === "static" ? evaluations[item.scholarship.id].status : catalogueEvaluation(item.award, context, catalogueAnswers[item.award.id] ?? {}).status;
  const orderedCards: ScholarshipListItem[] = [
    ...visibleScholarships.map((scholarship) => ({ kind: "static" as const, scholarship })),
    ...visibleCatalogue.map((award) => ({ kind: "catalogue" as const, award })),
  ].sort((left, right) => {
    const leftStatus = statusOf(left);
    const rightStatus = statusOf(right);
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

  // Changing view/search/sort starts again at page 1 (done in the handlers, so a page restored from the URL survives).
  const setView = (next: ListView) => { setChosenView(next); setPage(1); };

  useEffect(() => {
    if (!listLoaded) return;
    const href = listStateHref(window.location.search, { view: chosenView, q: search, sort, page });
    if (href !== window.location.pathname + window.location.search) window.history.replaceState(null, "", href);
  }, [listLoaded, chosenView, search, sort, page, urlTick]);

  // Closing the panel (Back/X/Escape) must keep the list where it is, not jump to where it was when opened.
  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => { window.history.scrollRestoration = previous; };
  }, []);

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

  const toggleSave = (kind: "static" | "catalogue", id: string, origin: "row" | "panel" = "row") => {
    const key = savedKey(kind, id);
    if (!userId) { setSaveNote({ key, origin, type: "signin" }); return; }
    setSaveNote({ key, origin, type: savedKeys.has(key) ? "removed" : "saved" });
    const wasSaved = savedKeys.has(key);
    setSavedKeys((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(key); else next.add(key);
      return next;
    });
    // The row leaves the Saved tab: hand focus to the row now in its place (or the one before), else the results.
    if (wasSaved && origin === "row" && view === "saved") {
      const index = paginatedCards.findIndex((item) => item.kind === kind && (item.kind === "static" ? item.scholarship.id : item.award.id) === id);
      const neighbour = paginatedCards[index + 1] ?? paginatedCards[index - 1];
      const neighbourKey = neighbour ? savedKey(neighbour.kind, neighbour.kind === "static" ? neighbour.scholarship.id : neighbour.award.id) : null;
      requestAnimationFrame(() => {
        const button = neighbourKey ? document.getElementById(`view-${neighbourKey}`) : null;
        if (button) button.focus(); else resultsRef.current?.focus({ preventScroll: true });
      });
    }
    const action = wasSaved ? unsaveAward(userId, kind, id) : saveAward(userId, kind, id);
    action.catch(() => {
      setSavedKeys((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(key); else next.delete(key);
        return next;
      });
      setSaveNote({ key, origin, type: "error" });
    });
  };

  useEffect(() => {
    const onPop = () => { openedInAppRef.current = false; setAwardParam(new URLSearchParams(window.location.search).get("award")); setUrlTick((n) => n + 1); };
    const query = window.matchMedia("(max-width: 900px)");
    const onQuery = () => setIsMobile(query.matches);
    onQuery();
    window.addEventListener("popstate", onPop);
    query.addEventListener("change", onQuery);
    return () => { window.removeEventListener("popstate", onPop); query.removeEventListener("change", onQuery); };
  }, []);

  // Closing (by button, Escape or browser Back) returns focus to the row that opened it, when it's on screen.
  useEffect(() => {
    if (awardParam) { lastAwardRef.current = awardParam; return; }
    if (lastAwardRef.current) {
      const opener = document.getElementById(`view-${lastAwardRef.current}`);
      if (opener) opener.focus({ preventScroll: true }); else resultsRef.current?.focus({ preventScroll: true });
    }
    lastAwardRef.current = null;
  }, [awardParam]);

  // Native history (Next 15 keeps useSearchParams in sync): a search-param-only router.push would
  // still fetch the RSC payload, and fall back to a full navigation when that fails (offline).
  const openAward = (key: string) => {
    if (guest) { setSignInPrompt(key); return; }
    if (key === awardParam) return;
    // Switching awards while the panel is open replaces, so one Back always closes the panel.
    if (awardParam && openedInAppRef.current) window.history.replaceState(null, "", awardHref(window.location.search, key));
    else window.history.pushState(null, "", awardHref(window.location.search, key));
    openedInAppRef.current = true;
    setAwardParam(key);
  };
  const closeAward = () => {
    if (openedInAppRef.current) window.history.back();
    else { window.history.replaceState(null, "", awardHref(window.location.search, null)); setAwardParam(null); }
    openedInAppRef.current = false;
  };

  // A signed-out visitor never sees the detail panel; a direct ?award= link becomes the sign-in prompt.
  useEffect(() => {
    if (!guest || !awardParam) return;
    setSignInPrompt(awardParam);
    window.history.replaceState(null, "", awardHref(window.location.search, null));
    openedInAppRef.current = false;
    setAwardParam(null);
  }, [guest, awardParam]);
  const closeSignInPrompt = () => {
    const key = signInPrompt;
    setSignInPrompt(null);
    if (key) document.getElementById(`view-${key}`)?.focus();
  };

  const groups = useMemo(() => routeGroups(catalogue), [catalogue]);
  const quickWins = useMemo(() => findQuickWins(catalogue, context, catalogueAnswers), [catalogue, context, catalogueAnswers]);
  const tourReady = authChecked && (!userId || tourSeenScholarships !== null);

  const selected = parseAwardParam(awardParam);
  const selectedScholarship = selected?.kind === "static" ? scholarships.find((scholarship) => scholarship.id === selected.id) : undefined;
  const selectedAward = selected?.kind === "catalogue" ? catalogue.find((award) => award.id === selected.id) : undefined;
  const selectedItem: ScholarshipListItem | null = selectedScholarship ? { kind: "static", scholarship: selectedScholarship } : selectedAward ? { kind: "catalogue", award: selectedAward } : null;
  const detailLoading = !selectedItem && selected?.kind === "catalogue" && catalogueStatus === "loading";
  // Wait for the session check so a signed-out visitor never sees a flash of the panel.
  const detailOpen = awardParam !== null && authChecked && !guest;
  const prompted = parseAwardParam(signInPrompt);
  const promptStatic = prompted?.kind === "static" ? scholarships.find((scholarship) => scholarship.id === prompted.id) : undefined;
  const promptAward = prompted?.kind === "catalogue" ? catalogue.find((award) => award.id === prompted.id) : undefined;
  const promptItem: ScholarshipListItem | null = promptStatic ? { kind: "static", scholarship: promptStatic } : promptAward ? { kind: "catalogue", award: promptAward } : null;

  const noteFor = (item: ScholarshipListItem, origin: "row" | "panel") => {
    const id = item.kind === "static" ? item.scholarship.id : item.award.id;
    const key = savedKey(item.kind, id);
    if (saveNote?.key !== key || saveNote.origin !== origin) return null;
    if (saveNote.type === "error") return <p className={`${styles.hint} ${styles.hintError}`}>Couldn&apos;t save that right now, try again.</p>;
    if (saveNote.type === "signin") return <p className={styles.hint}>Sign in to save scholarships. <Link href={saveSignInHref(item.kind, id, origin === "panel")}>Sign in</Link></p>;
    if (saveNote.type === "removed") return <p className={styles.hint}>Removed from saved.</p>;
    const facts = itemFacts(item);
    const open = facts.deadline.status === "Open" && facts.deadline.date;
    const when = open ? facts.deadline.date!.toLocaleDateString("en-CA", { month: "long", day: "numeric" }) : "";
    return <p className={styles.hint}>Saved.
      {open && item.kind === "catalogue" && (remindersOn === true ? ` We'll email one reminder before ${when}.` : remindersOn === false ? <> Reminder emails are off — <Link href="/settings">turn them on in Settings</Link>.</> : null)}
      {open && <> {calendarButton(item)}</>}
    </p>;
  };

  // Only for an Open deadline with a date (awardFacts); the .ics says the date is QScout's extraction unless verified.
  const calendarButton = (item: ScholarshipListItem) => {
    const { deadline } = itemFacts(item);
    if (deadline.status !== "Open" || !deadline.date) return null;
    const id = item.kind === "static" ? item.scholarship.id : item.award.id;
    return <button type="button" className={styles.hintButton} onClick={() => downloadDeadlineIcs({ id: savedKey(item.kind, id), title: titleOf(item), date: deadline.date!, sourceUrl: (item.kind === "static" ? item.scholarship.sourceUrl : item.award.sourceUrl) ?? officialScholarshipsUrl, verified: deadline.verified })}>Add to calendar</button>;
  };

  const compareMessage = compareHint ? `You can compare up to ${MAX_COMPARE} awards.${compareHint % 2 ? "" : "\u00a0"}` : `${compareKeys.length} selected${compareKeys.length < 2 ? ". Pick one more to compare." : ""}`;
  const toggleCompare = (key: string) => {
    if (compareKeys.includes(key)) { setCompareKeys((current) => current.filter((existing) => existing !== key)); setCompareHint(0); }
    else if (compareKeys.length >= MAX_COMPARE) setCompareHint((n) => n + 1);
    else setCompareKeys((current) => [...current, key]);
  };

  const detailContent = (item: ScholarshipListItem) => {
    const id = item.kind === "static" ? item.scholarship.id : item.award.id;
    const key = savedKey(item.kind, id);
    const facts = itemFacts(item);
    const status = statusOf(item);
    const source = item.kind === "static" ? item.scholarship : item.award;
    const guide = howToApply(source);
    const closed = facts.deadline.status === "Closed";
    const audience = item.kind === "static" ? item.scholarship.summary : catalogueAudience(item.award);
    // Same answers /eligibility works from: profile defaults under the student's own device-local answers.
    const defaults: Record<string, AnswerValue> = item.kind === "static" ? staticProfileDefaults(item.scholarship, context) : catalogueProfileDefaults(item.award, context);
    const merged = { ...defaults, ...(item.kind === "static" ? manualStaticAnswers[id] : catalogueAnswers[id]) };
    const likelyFit = item.kind === "static" || initiallyLooksEligible(item.award, context);
    const questions = item.kind === "static" ? item.scholarship.questions : likelyFit ? catalogueQuestions(item.award) : [];
    const openQuestions = questions.filter((question) => !isResolvedFromProfile(merged[question.id], defaults[question.id]));
    const answered = openQuestions.filter((question) => merged[question.id]).length;
    const model = item.kind === "catalogue" && personalized ? catalogueEligibility(item.award, context, merged) : null;
    const reason = item.kind === "static" ? evaluations[id].reason : catalogueEvaluation(item.award, context, catalogueAnswers[id] ?? {}).reason;
    const showCheck = !closed && questions.length > 0;
    const officialUrl = source.sourceUrl ?? officialScholarshipsUrl;
    return <>
      <ProductTour steps={detailTourSteps(personalized, !!userId)} storageKey="qscout-tour-seen-award-detail" autoStart={false} />
      <div role="status">{noteFor(item, "panel")}</div>
      <section className={styles.detailSection} aria-labelledby="detail-overview" data-tour-step="detail-overview">
        <h3 id="detail-overview" className={styles.detailHeading}>Overview</h3>
        {audience && <p className={styles.detailAudience}>{audience}</p>}
        <dl className={styles.detailFacts}>
          <div><dt>Amount</dt><dd>{facts.amountLabel}</dd></div>
          <div><dt>Deadline</dt><dd>{facts.deadline.status}{facts.deadline.label !== facts.deadline.status && <> · {facts.deadline.label}</>}</dd></div>
          <div><dt>Application</dt><dd>{applicationTypeLabel[guide.type]}</dd></div>
        </dl>
        <details className={styles.detailMore}>
          <summary>About this award</summary>
          <p>{item.kind === "static" ? item.scholarship.application : item.award.details}</p>
        </details>
      </section>

      <section className={styles.detailSection} aria-labelledby="detail-qualify">
        <h3 id="detail-qualify" className={styles.detailHeading} data-tour-step="detail-qualify">Do I qualify?</h3>
        {personalized
          ? <p className={styles.detailText}><b>{rowStatusText(status, true)}.</b> {reason}</p>
          : <p className={styles.detailText}>A free profile shows whether you qualify. <Link href="/">{userId ? "Finish your profile" : "Create a free profile"}</Link></p>}
        {model && <div className="scholarship-check-groups"><RequirementGroups model={model} likelyFit={likelyFit} headingLevel={4} /></div>}
        {item.kind === "static" && <><h4 className={styles.detailSubheading}>Published requirements</h4><ul className={styles.detailList}>{item.scholarship.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul></>}
        {showCheck && (personalized
          ? <div className={styles.detailCheck} data-tour-step="detail-check">
            {openQuestions.length > 0 && <span className={styles.detailNote}>{answered}/{openQuestions.length} questions answered</span>}
            <Link className={styles.detailCta} onClick={rememberListReturn} href={eligibilityHref(item.kind, id)}>{answered > 0 ? "Continue eligibility check" : "Check eligibility"}</Link>
          </div>
          : <Link className={styles.actionLink} data-tour-step="detail-check" onClick={rememberListReturn} href={eligibilityHref(item.kind, id)}>Check your eligibility</Link>)}
      </section>

      <section className={styles.detailSection} aria-labelledby="detail-apply">
        <h3 id="detail-apply" className={styles.detailHeading} data-tour-step="detail-apply">How to apply</h3>
        <HowToApply guide={guide} routeInfo={routeContext(source, groups)} />
        {savedKeys.has(key) && <ApplicationProgress awardKey={key} guide={guide} status={savedStatus[key] ?? "not-started"} deadlineClosed={closed} />}
        <h4 className={styles.detailSubheading}>Deadline</h4>
        {facts.deadline.date
          ? <p className={styles.detailText}>{facts.deadline.status}: {facts.deadline.label}.{facts.deadline.others && <> Other cycles: {facts.deadline.others}.</>}{facts.deadline.note && <> {facts.deadline.note}.</>}</p>
          : <p className={styles.detailText}>Date unconfirmed. QScout couldn&apos;t find a deadline date in the published description, so check the official page for when applications are due.</p>}
        <p className={styles.detailNote}>{facts.provenance}.{!facts.deadline.verified && facts.deadline.date && " Confirm the date on the official page before you apply."}</p>
        {savedKeys.has(key) && calendarButton(item) && <p className={styles.detailText}>{calendarButton(item)}</p>}
        {officialUrl !== guide.destination.url && <a className={styles.actionLink} href={officialUrl} target="_blank" rel="noreferrer">{item.kind === "static" ? item.scholarship.sourceLabel ?? "View official Queen’s scholarship page" : "View official Queen’s scholarship page"} <ExternalLink size={13} /></a>}
      </section>
    </>;
  };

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
      <ProductTour steps={scholarshipsTourSteps(personalized, !!userId)} storageKey="qscout-tour-seen-scholarships" autoStart={!hasHighlightParam && !hasAwardParam && tourReady} seenOverride={tourSeenScholarships ?? undefined} onSeenChange={() => { if (userId) { markTourSeen(userId, "scholarships"); setTourSeenScholarships(true); } }} />
    </header>

    <div className={`${styles.body}${detailOpen ? ` ${styles.bodyWithDetail}` : ""}`}>
      <div className={styles.rail}>
        <input className={styles.searchInput} aria-label="Search scholarships" placeholder="Search awards" data-tour-step="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <div className={styles.controls}>
          <label>Sort<select value={sort} onChange={(event) => { setSort(event.target.value as "match" | "deadline"); setPage(1); }}><option value="match">{personalized ? "Best match" : "A to Z"}</option><option value="deadline">Closest deadline</option></select></label>
        </div>
        <nav className={styles.filterList} aria-label="Filter scholarships" data-tour-step="tabs">
          {([["recommended", "Recommended for you", recommendedCount], ["all", "All routes", totalRoutes], ["matches", "Strong matches", totalMatches], ["review", "Needs review", totalReviews], ["saved", "Saved", savedKeys.size]] as const).filter(([key]) => personalized || key === "all" || key === "saved").map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={view === key} className={`${styles.filterItem}${view === key ? ` ${styles.filterItemActive}` : ""}`} onClick={() => setView(key)}>
              {label}<span className={styles.filterCount}>{count}</span>
            </button>
          ))}
        </nav>
        <button type="button" className={`${styles.compareToggle}${compareMode ? ` ${styles.compareToggleOn}` : ""}`} aria-pressed={compareMode} onClick={() => { setCompareMode((on) => !on); setCompareKeys([]); setCompareHint(0); }}>Compare awards</button>
        <div className={styles.railNote}>
          <p className={styles.railNoteTitle}>Queen&apos;s scholarship catalogue</p>
          <p>{catalogueStatus === "loading" ? "Loading every listed award…" : catalogueStatus === "ready" ? `${catalogue.length} awards loaded from the published catalogue${catalogueFetchedAt ? ` · Catalogue fetched ${new Date(catalogueFetchedAt).toLocaleDateString()}` : ""}` : "The live catalogue is unavailable; showing the core routes."}</p>
        </div>
      </div>

      <div className={styles.list}>
        {authChecked && !personalized && <div className={styles.notice}>
          <span className={styles.noticeText}>{userId ? "Finish your profile to see which scholarships fit you. You can browse every award without one." : "Create a free profile to see which scholarships fit you. You can browse every award without one."}</span>
          <Link href="/">{userId ? "Finish your profile" : "Create a free profile"}</Link>
        </div>}
        {saveFailed && <div className={styles.notice} role="status"><span className={styles.noticeText}>Couldn&apos;t save that award after sign-in. Tap its bookmark to try again.</span></div>}
        {personalized && userId && quickWins.length > 0 && !nudgeDismissed && <div className={styles.notice}>
          <span className={styles.noticeText}>{quickWins.length} {quickWins.length === 1 ? "award is" : "awards are"} close to being a match — open its eligibility check to find out.</span>
          <details className={styles.noticeList}><summary>Show best matches <ChevronDown size={14} /></summary><ul>{quickWins.slice(0, 5).map((award) => <li key={award.id}><Link onClick={rememberListReturn} href={eligibilityHref("catalogue", award.id)}>{award.title}</Link></li>)}</ul></details>
          <button type="button" className={styles.noticeDismiss} onClick={() => setNudgeDismissed(true)}>Dismiss</button>
        </div>}

        <section ref={resultsRef} tabIndex={-1} className={styles.results} aria-label="Scholarship results">
          <div className={styles.ledger} key={`${view}-${activePage}`}>{paginatedCards.map((item, index) => {
            const id = item.kind === "static" ? item.scholarship.id : item.award.id;
            const key = savedKey(item.kind, id);
            return <AwardRow key={key} kind={item.kind} id={id} title={titleOf(item)} audience={item.kind === "static" ? item.scholarship.summary : catalogueAudience(item.award)} facts={itemFacts(item)} status={statusOf(item)} assessed={personalized} saved={savedKeys.has(key)} selected={awardParam === key} onToggleSave={() => toggleSave(item.kind, id)} onView={() => openAward(key)} note={noteFor(item, "row")} compare={compareMode ? { checked: compareKeys.includes(key), onChange: () => toggleCompare(key) } : undefined} isGlowing={glowingId === `card-${key.replace(":", "-")}`} isFirstCard={index === 0} />;
          })}</div>

          {orderedCards.length > 0 && pageCount > 1 && <nav className={styles.pagination} aria-label="Scholarship pages">
            <span className={styles.pageInfo}>Showing {(activePage - 1) * pageSize + 1}–{Math.min(activePage * pageSize, orderedCards.length)} of {orderedCards.length}</span>
            <button type="button" className={styles.pageButton} disabled={activePage === 1} onClick={() => setPage(Math.max(1, activePage - 1))}>Previous</button>
            <button type="button" className={styles.pageButton} disabled={activePage === pageCount} onClick={() => setPage(Math.min(pageCount, activePage + 1))}>Next</button>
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

      {promptItem && <DetailSignInPrompt kind={promptItem.kind} id={promptItem.kind === "static" ? promptItem.scholarship.id : promptItem.award.id} title={titleOf(promptItem)} onClose={closeSignInPrompt} />}
      {detailOpen && <AwardDetail awardKey={awardParam} action={selectedItem ? <SaveButton saved={savedKeys.has(awardParam)} title={titleOf(selectedItem)} onClick={() => toggleSave(selectedItem.kind, selectedItem.kind === "static" ? selectedItem.scholarship.id : selectedItem.award.id, "panel")} /> : null} title={selectedItem ? titleOf(selectedItem) : detailLoading ? "Loading award…" : selected?.kind === "catalogue" && catalogueStatus === "offline" ? "Catalogue unavailable" : "This award couldn’t be found"} modal={isMobile} onClose={closeAward}>
        {selectedItem ? detailContent(selectedItem) : detailLoading
          ? <p className={styles.detailAudience} role="status">Loading the Queen&apos;s catalogue…</p>
          : selected?.kind === "catalogue" && catalogueStatus === "offline"
            ? <><p className={styles.detailAudience}>The Queen&apos;s catalogue couldn&apos;t be loaded right now, so this award can&apos;t be shown. Try again later.</p><button type="button" className={styles.pageButton} onClick={closeAward}>Close</button></>
          : <><p className={styles.detailAudience}>It may have been renamed or removed from the catalogue, or the link is incomplete.</p><button type="button" className={styles.pageButton} onClick={closeAward}>Close</button></>}
      </AwardDetail>}
    </div>

    {/* Always mounted so screen readers announce changes; the nbsp alternation re-announces a repeated refusal. */}
    <p role="status" className={styles.srOnly}>{compareMode && compareKeys.length > 0 ? compareMessage : ""}</p>
    {compareMode && compareKeys.length > 0 && <div className={styles.compareBar} role="region" aria-label="Compare awards">
      <span>{compareMessage}</span>
      {compareKeys.length >= 2 ? <Link className={styles.compareGo} href={compareHref(compareKeys)}>Compare ({compareKeys.length})</Link> : <span className={styles.compareGo} aria-disabled="true">Compare ({compareKeys.length})</span>}
      <button type="button" onClick={() => { setCompareKeys([]); setCompareHint(0); }}>Clear</button>
    </div>}

    <p className={styles.disclaimer}>QScout&apos;s eligibility summaries help you decide where to spend your time. Requirements, deadlines, and award amounts can change, so QScout labels anything that needs a final confirmation before you submit.</p>
  </main>;
}
