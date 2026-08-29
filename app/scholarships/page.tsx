"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, Bookmark, CalendarPlus, Check, ChevronDown, CircleHelp, ExternalLink, Sparkles, TriangleAlert } from "lucide-react";
import Logo from "../components/Logo";
import { ProductTour, type TourStep } from "../components/ProductTour";
import { getSupabaseClient, loadProfile, readJson } from "../lib/profile";
import { loadSavedAwards, saveAward, unsaveAward, setApplicationStatus, APPLICATION_STATUS_OPTIONS, type ApplicationStatus } from "../lib/saved-scholarships";
import { deadlineSortKey, extractDeadline, resolveDeadlineDate } from "../lib/deadline";
import { buildIcsEvent, type IcsEventInput } from "../lib/ics";
import { scholarships, statusText, staticLooksEligible, type AnswerValue, type Evaluation, type EvaluationStatus, type ScholarshipDefinition } from "../lib/scholarships-data";
import {
  catalogueChecklist,
  catalogueConfidence,
  catalogueEvaluation,
  catalogueMatchScore,
  catalogueQuestions,
  catalogueRequirementSentences,
  emptyContext,
  findQuickWins,
  initiallyLooksEligible,
  recommendedAward,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "../lib/catalogue-matching";

const SilkBackground = dynamic(() => import("../components/SilkBackground"), { ssr: false });

type ScholarshipListItem =
  | { kind: "static"; scholarship: ScholarshipDefinition }
  | { kind: "catalogue"; award: CatalogueAward };

const officialScholarshipsUrl = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";

function eligibilityHref(kind: "static" | "catalogue", id: string) {
  return `/eligibility?kind=${kind}&id=${encodeURIComponent(id)}`;
}

const defaultAnswers = Object.fromEntries(scholarships.map((scholarship) => [scholarship.id, {}])) as Record<string, Record<string, AnswerValue>>;

const SCHOLARSHIPS_TOUR_STEPS: TourStep[] = [
  { target: "summary", title: "Your numbers at a glance", body: "See how many strong matches you have, how many still need review, and how many funding routes exist in total." },
  { target: "tabs", title: "Filter your matches", body: "Recommended for you shows awards that fit your profile. Switch to All routes, Strong matches, Needs review, or Saved to narrow further." },
  { target: "search", title: "Search by name", body: "Looking for a specific scholarship? Search across every award in the catalogue." },
  { target: "card", title: "Reading a result", body: "Each card shows its match status, a bookmark icon to keep the award in your Saved tab, and an eligibility check for the questions that decide whether you qualify." },
];

function savedKey(kind: "static" | "catalogue", id: string) {
  return `${kind}:${id}`;
}

function downloadDeadlineIcs(input: IcsEventInput) {
  const ics = buildIcsEvent(input);
  const blob = new Blob([ics], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${input.id.replace(/[^a-z0-9]+/gi, "-")}-deadline.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function deriveStaticAnswers(context: ScholarshipContext): Record<string, Record<string, AnswerValue>> {
  const stage = context.studyStage;
  const knownStage = stage === "current-undergrad" || stage === "entering-undergrad" || stage === "graduate";
  const hasEligibilityGroup = (context.eligibilityGroups?.length ?? 0) > 0;
  const isVarsityAthlete = context.eligibilityGroups?.includes("Varsity athlete") ?? false;
  return {
    "general-bursary": {
      enrolled: stage === "current-undergrad" ? "yes" : "unsure",
      need: context.financialNeed ?? "unsure",
      aid: "unsure",
      residency: context.residency,
      fullTime: "unsure",
    },
    "admission-bursaries": {
      firstPostsecondary: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      enteringFirstYear: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      need: context.financialNeed ?? "unsure",
      residency: context.residency,
    },
    "commitment-bursary": {
      enteringFirstYear: stage === "entering-undergrad" ? "yes" : knownStage ? "no" : "unsure",
      need: context.financialNeed ?? "unsure",
      group: hasEligibilityGroup ? "yes" : "unsure",
      residency: "unsure",
    },
    "automatic-awards": {
      stage: stage === "graduate" ? "graduate" : stage === "entering-undergrad" ? "entering" : stage === "current-undergrad" ? "current" : "unsure",
      academic: context.academicStanding === "strong" ? "strong" : "unsure",
      registered: "unsure",
    },
    "ogs": {
      graduate: stage === "graduate" ? "yes" : knownStage ? "no" : "unsure",
      year: "unsure",
      academic: context.academicStanding === "strong" ? "yes" : "unsure",
      residency: context.residency === "international" ? "visa" : context.residency === "canadian" || context.residency === "permanent-resident" ? "canadian-pr" : "unsure",
    },
    "athletic-awards": {
      student: stage === "current-undergrad" ? "yes" : "unsure",
      varsity: isVarsityAthlete ? "yes" : "unsure",
      academic: "unsure",
    },
  };
}

function ScholarshipCard({ scholarship, answers, saved, onToggleSave, deadlineText, actionHint, isGlowing, isFirstCard, applicationStatus, onStatusChange }: { scholarship: ScholarshipDefinition; answers: Record<string, AnswerValue>; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean; isFirstCard?: boolean; applicationStatus?: ApplicationStatus; onStatusChange?: (status: ApplicationStatus) => void }) {
  const evaluation = scholarship.evaluate(answers);
  const eligibilityQuestions = staticLooksEligible(scholarship, answers) ? scholarship.questions : [];
  const deadlineDate = deadlineText ? resolveDeadlineDate(deadlineText) : null;

  return <article id={`card-static-${scholarship.id}`} tabIndex={-1} data-tour-step={isFirstCard ? "card" : undefined} className={`scholarship-match-card ${evaluation.status}${isGlowing ? " highlight-glow" : ""}`}>
    <div className="scholarship-match-card-top">
      <div><span className="scholarship-page-label">{scholarship.label}</span><h3>{scholarship.title}</h3><p>{scholarship.summary}</p></div>
      <div className="scholarship-match-card-actions">
        <button type="button" className={`scholarship-save-toggle${saved ? " saved" : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button>
        <span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span>
      </div>
    </div>
    {actionHint === "signin" && <p className="scholarship-save-signin-hint">Sign in to save scholarships. <Link href="/">Sign in</Link></p>}
    {actionHint === "error" && <p className="scholarship-save-error-hint">Couldn&apos;t save that right now, try again.</p>}
    <div className="scholarship-match-meta"><span><b>Value:</b> {scholarship.value}</span><span><b>Application:</b> {scholarship.application}</span></div>
    {/* deadlineText (and therefore this button) is only ever set on the Saved tab -- see the "view === \"saved\"" check where it's populated. */}
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}{deadlineDate && <button type="button" className="scholarship-add-to-calendar" onClick={() => downloadDeadlineIcs({ id: savedKey("static", scholarship.id), title: scholarship.title, date: deadlineDate, sourceUrl: officialScholarshipsUrl })}><CalendarPlus size={13} />Add to calendar</button>}</p>}
    {applicationStatus && onStatusChange && <label className={`scholarship-application-status ${applicationStatus}`}>Application status<select value={applicationStatus} onChange={(event) => onStatusChange(event.target.value as ApplicationStatus)}>{APPLICATION_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {evaluation.status === "match" && <a className="scholarship-official-link" href={officialScholarshipsUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
    {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className="scholarship-eligibility-link" href={eligibilityHref("static", scholarship.id)}>Open eligibility check</Link>}
    <details className="scholarship-details">
      <summary>Requirements shown in QScout <ChevronDown size={15} /></summary>
      <ul>{scholarship.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>
    </details>
  </article>;
}

function confidenceLabel(confidence: "high" | "medium" | "low" | null) {
  if (confidence === "high") return "High";
  if (confidence === "medium") return "Medium";
  return "Low";
}

function eligibilityPhrase(status: EvaluationStatus) {
  return status === "match" ? "You appear eligible" : "Possibly eligible — needs more information";
}

function CatalogueCard({ award, context, answers, saved, onToggleSave, deadlineText, actionHint, isGlowing, isFirstCard, applicationStatus, onStatusChange }: { award: CatalogueAward; context: ScholarshipContext; answers: Record<string, AnswerValue>; saved: boolean; onToggleSave: () => void; deadlineText?: string | null; actionHint?: "signin" | "error"; isGlowing?: boolean; isFirstCard?: boolean; applicationStatus?: ApplicationStatus; onStatusChange?: (status: ApplicationStatus) => void }) {
  const likelyEligible = initiallyLooksEligible(award, context);
  const eligibilityQuestions = likelyEligible ? catalogueQuestions(award) : [];
  const evaluation = catalogueEvaluation(award, context, answers);
  const requirementSentences = catalogueRequirementSentences(award);
  const checklist: ChecklistItem[] = evaluation.status === "not-eligible" ? [] : catalogueChecklist(award, context, answers);
  const matchScore = catalogueMatchScore(checklist);
  const confidence = catalogueConfidence(checklist);
  const deadlineDate = deadlineText ? resolveDeadlineDate(deadlineText) : null;

  return <article id={`card-catalogue-${award.id}`} tabIndex={-1} data-tour-step={isFirstCard ? "card" : undefined} className={`scholarship-match-card catalogue-award ${evaluation.status}${isGlowing ? " highlight-glow" : ""}`}>
    <div className="scholarship-match-card-top"><div><span className="scholarship-page-label">{award.section}</span><h3>{award.title}</h3><p>{requirementSentences.slice(0, 2).join(" ")}</p></div><div className="scholarship-match-card-actions"><button type="button" className={`scholarship-save-toggle${saved ? " saved" : ""}`} onClick={onToggleSave} aria-label={saved ? "Remove from saved scholarships" : "Save this scholarship"}><Bookmark size={16} fill={saved ? "currentColor" : "none"} /></button><span className={`scholarship-status ${evaluation.status}`}>{evaluation.status === "match" && <Check size={13} />}{statusText(evaluation.status)}</span></div></div>
    {actionHint === "signin" && <p className="scholarship-save-signin-hint">Sign in to save scholarships. <Link href="/">Sign in</Link></p>}
    {actionHint === "error" && <p className="scholarship-save-error-hint">Couldn&apos;t save that right now, try again.</p>}
    {/* deadlineText (and therefore this button) is only ever set on the Saved tab -- see the "view === \"saved\"" check where it's populated. */}
    {deadlineText && <p className="scholarship-save-deadline">Deadline mentioned in this award&apos;s description: {deadlineText}{deadlineDate && <button type="button" className="scholarship-add-to-calendar" onClick={() => downloadDeadlineIcs({ id: savedKey("catalogue", award.id), title: award.title, date: deadlineDate, sourceUrl: award.sourceUrl })}><CalendarPlus size={13} />Add to calendar</button>}</p>}
    {applicationStatus && onStatusChange && <label className={`scholarship-application-status ${applicationStatus}`}>Application status<select value={applicationStatus} onChange={(event) => onStatusChange(event.target.value as ApplicationStatus)}>{APPLICATION_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
    <div className="scholarship-match-reason"><Sparkles size={15} /><span>{evaluation.reason}</span></div>
    {matchScore !== null && (
      <details className="scholarship-match-breakdown">
        <summary>{matchScore}% Match · {confidenceLabel(confidence)} confidence <ChevronDown size={15} /></summary>
        <p className="scholarship-match-breakdown-eligibility">Eligibility: {eligibilityPhrase(evaluation.status)}</p>
        <ul className="scholarship-checklist">
          {checklist.map((item) => (
            <li key={item.signal} className={`scholarship-checklist-item ${item.status}`} aria-label={`${item.status === "met" ? "Met" : item.status === "flagged" ? "Needs review" : "Unknown"}: ${item.label}`}>
              {item.status === "met" && <Check size={14} />}
              {item.status === "flagged" && <TriangleAlert size={14} />}
              {item.status === "unknown" && <CircleHelp size={14} />}
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </details>
    )}
    {evaluation.status === "match" && <a className="scholarship-official-link" href={award.sourceUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a>}
    {evaluation.status === "review" && eligibilityQuestions.length > 0 && <Link className="scholarship-eligibility-link" href={eligibilityHref("catalogue", award.id)}>Open eligibility check</Link>}
    <details className="scholarship-details"><summary>Show all requirements in QScout <ChevronDown size={15} /></summary><p className="catalogue-full-details">{award.details}</p></details>
  </article>;
}

export default function ScholarshipMatchesPage() {
  const [answers, setAnswers] = useState(defaultAnswers);
  const [view, setView] = useState<"recommended" | "all" | "matches" | "review" | "saved">("recommended");
  const [catalogue, setCatalogue] = useState<CatalogueAward[]>([]);
  const [catalogueAnswers, setCatalogueAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  const [context, setContext] = useState<ScholarshipContext>(emptyContext);
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [catalogueFetchedAt, setCatalogueFetchedAt] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [actionHint, setActionHint] = useState<{ key: string; type: "signin" | "error" } | null>(null);
  const [highlightTarget, setHighlightTarget] = useState<{ id: string; kind: "static" | "catalogue" } | null>(null);
  const [glowingId, setGlowingId] = useState<string | null>(null);
  const [applicationStatuses, setApplicationStatuses] = useState<Map<string, ApplicationStatus>>(new Map());
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const manualStaticAnswersRef = useRef<Record<string, Record<string, AnswerValue>>>({});
  // Read in the render body, not an effect: ProductTour's own auto-start effect runs before the
  // effect below that parses this param into state, so the decision has to be ready at mount time.
  // A chat-assistant deep link is already scrolling, focusing and glow-highlighting one card --
  // auto-opening the tour on top of that would lock scroll, dim the page, break the focus trap
  // (the highlighted card is outside the tooltip), and expire the glow before the tour ends.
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
        setContext((current) => ({ ...current, ...profile, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
      } catch { /* use the general answers */ }
    }
    fetch("/api/scholarships").then((response) => { if (!response.ok) throw new Error("Catalogue unavailable"); return response.json() as Promise<{ scholarships: CatalogueAward[]; fetchedAt: string }>; }).then((data) => { setCatalogue(data.scholarships); setCatalogueFetchedAt(data.fetchedAt); setCatalogueStatus("ready"); }).catch(() => setCatalogueStatus("offline"));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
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
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUserId(session?.user?.id ?? null));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) { setSavedKeys(new Set()); setApplicationStatuses(new Map()); return; }
    loadSavedAwards(userId).then((rows) => {
      setSavedKeys(new Set(rows.map((row) => savedKey(row.kind, row.id))));
      setApplicationStatuses(new Map(rows.map((row) => [savedKey(row.kind, row.id), row.status])));
    });
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    loadProfile(userId).then((profile) => {
      if (!profile) return;
      setContext((current) => ({ ...current, ...profile, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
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

  const evaluations = useMemo(() => Object.fromEntries(scholarships.map((scholarship) => [scholarship.id, scholarship.evaluate(answers[scholarship.id] ?? {})])) as Record<string, Evaluation>, [answers]);
  const matches = scholarships.filter((scholarship) => evaluations[scholarship.id].status === "match");
  const reviewCount = scholarships.filter((scholarship) => evaluations[scholarship.id].status === "review").length;
  const normalizedSearch = search.trim().toLowerCase();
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
  const itemKey = (item: ScholarshipListItem) => item.kind === "static" ? savedKey("static", item.scholarship.id) : savedKey("catalogue", item.award.id);
  const applicationStatusPriority = (status: ApplicationStatus) => status === "not-started" || status === "in-progress" ? 0 : status === "submitted" ? 1 : 2;
  const orderedCards: ScholarshipListItem[] = [
    ...visibleScholarships.map((scholarship) => ({ kind: "static" as const, scholarship })),
    ...visibleCatalogue.map((award) => ({ kind: "catalogue" as const, award })),
  ].sort((left, right) => {
    const leftStatus = left.kind === "static" ? evaluations[left.scholarship.id].status : catalogueEvaluation(left.award, context, catalogueAnswers[left.award.id] ?? {}).status;
    const rightStatus = right.kind === "static" ? evaluations[right.scholarship.id].status : catalogueEvaluation(right.award, context, catalogueAnswers[right.award.id] ?? {}).status;
    const priority = (status: EvaluationStatus) => status === "match" ? 0 : status === "review" ? 1 : 2;
    if (view === "saved") {
      const leftAppStatus = applicationStatuses.get(itemKey(left)) ?? "not-started";
      const rightAppStatus = applicationStatuses.get(itemKey(right)) ?? "not-started";
      const statusDiff = applicationStatusPriority(leftAppStatus) - applicationStatusPriority(rightAppStatus);
      if (statusDiff !== 0) return statusDiff;
      const deadlineDiff = deadlineSortKey(itemDeadlineText(left)) - deadlineSortKey(itemDeadlineText(right));
      return deadlineDiff !== 0 ? deadlineDiff : priority(leftStatus) - priority(rightStatus);
    }
    return priority(leftStatus) - priority(rightStatus);
  });
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(orderedCards.length / pageSize));
  const activePage = Math.min(page, pageCount);
  const paginatedCards = orderedCards.slice((activePage - 1) * pageSize, activePage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [view, search, catalogue.length]);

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
    const previousStatus = applicationStatuses.get(key);
    setSavedKeys((current) => {
      const next = new Set(current);
      if (wasSaved) next.delete(key); else next.add(key);
      return next;
    });
    setApplicationStatuses((current) => {
      const next = new Map(current);
      if (wasSaved) next.delete(key); else next.set(key, "not-started");
      return next;
    });
    const action = wasSaved ? unsaveAward(userId, kind, id) : saveAward(userId, kind, id);
    action.catch(() => {
      setSavedKeys((current) => {
        const next = new Set(current);
        if (wasSaved) next.add(key); else next.delete(key);
        return next;
      });
      setApplicationStatuses((current) => {
        const next = new Map(current);
        if (wasSaved && previousStatus) next.set(key, previousStatus);
        else if (!wasSaved) next.delete(key);
        return next;
      });
      setActionHint({ key, type: "error" });
    });
  };

  const changeApplicationStatus = (kind: "static" | "catalogue", id: string, status: ApplicationStatus) => {
    if (!userId) return;
    setActionHint(null);
    const key = savedKey(kind, id);
    const previousStatus = applicationStatuses.get(key);
    setApplicationStatuses((current) => new Map(current).set(key, status));
    setApplicationStatus(userId, kind, id, status).catch(() => {
      setApplicationStatuses((current) => {
        const next = new Map(current);
        if (previousStatus) next.set(key, previousStatus);
        else next.delete(key);
        return next;
      });
      setActionHint({ key, type: "error" });
    });
  };

  const quickWins = useMemo(() => findQuickWins(catalogue, context, catalogueAnswers), [catalogue, context, catalogueAnswers]);

  return <main className="scholarship-page">
    <SilkBackground speed={5} scale={1} color="#11335D" noiseIntensity={1.5} rotation={0} />
    <div className="scholarship-page-top"><Link className="scholarship-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><Link href="/" aria-label="QScout home"><Logo /></Link></div>
    <section className="scholarship-page-hero"><p className="eyebrow">BUILT FOR QUEEN&apos;S STUDENTS • SCHOLARSHIP MATCHES</p><h1>Find funding that fits<span>✦</span></h1><p>QScout asks different questions for every scholarship, then explains which requirements you meet, which need review, and what to prepare next.</p></section>
    <section className="scholarship-page-card" aria-labelledby="matches-title">
      <div className="scholarship-page-card-heading"><div><p className="type">PERSONALIZED ELIGIBILITY CHECK</p><h2 id="matches-title">Your scholarship workspace</h2><p className="scholarship-workspace-intro">{totalMatches} strong {totalMatches === 1 ? "match" : "matches"} so far. Complete each card’s questions to make the result more precise.</p><ProductTour steps={SCHOLARSHIPS_TOUR_STEPS} storageKey="qscout-tour-seen-scholarships" autoStart={!hasHighlightParam} /></div><div className="scholarship-page-badge"><Sparkles size={16} />Requirements on QScout</div></div>
      {userId && quickWins.length > 0 && !nudgeDismissed && <div className="scholarship-quickwins-banner"><div><Sparkles size={16} /><span>{quickWins.length} {quickWins.length === 1 ? "award is" : "awards are"} close to being a match — open eligibility check to find out.</span></div><details><summary>Show best matches <ChevronDown size={15} /></summary><ul>{quickWins.slice(0, 5).map((award) => <li key={award.id}><Link href={eligibilityHref("catalogue", award.id)}>{award.title}</Link></li>)}</ul></details><button type="button" onClick={() => setNudgeDismissed(true)}>Dismiss</button></div>}
      <div className="scholarship-summary" data-tour-step="summary"><div><strong>{totalMatches}</strong><span>strong matches</span></div><div><strong>{totalReviews}</strong><span>to review</span></div><div><strong>{totalRoutes}</strong><span>funding routes</span></div></div>
      <div className="scholarship-tabs" data-tour-step="tabs"><button className={view === "recommended" ? "active" : ""} type="button" onClick={() => setView("recommended")}>Recommended for you <span>{recommendedCount}</span></button><button className={view === "all" ? "active" : ""} type="button" onClick={() => setView("all")}>All routes <span>{totalRoutes}</span></button><button className={view === "matches" ? "active" : ""} type="button" onClick={() => setView("matches")}>Strong matches <span>{totalMatches}</span></button><button className={view === "review" ? "active" : ""} type="button" onClick={() => setView("review")}>Needs review <span>{totalReviews}</span></button><button className={view === "saved" ? "active" : ""} type="button" onClick={() => setView("saved")}>Saved <span>{savedKeys.size}</span></button></div>
      <div className="scholarship-catalogue-toolbar"><div><b>Queen’s scholarship catalogue</b><small>{catalogueStatus === "loading" ? "Loading every listed award…" : catalogueStatus === "ready" ? `${catalogue.length} awards loaded from the published catalogue${catalogueFetchedAt ? ` · updated ${new Date(catalogueFetchedAt).toLocaleDateString()}` : ""}` : "The live catalogue is unavailable; showing the core routes."}</small></div><input aria-label="Search scholarships" placeholder="Search awards" data-tour-step="search" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <div className="scholarship-page-list scholarship-match-list">{paginatedCards.map((item, index) => {
        const deadlineText = view === "saved" ? itemDeadlineText(item) : undefined;
        return item.kind === "static"
          ? <ScholarshipCard key={item.scholarship.id} scholarship={item.scholarship} answers={answers[item.scholarship.id] ?? {}} saved={savedKeys.has(savedKey("static", item.scholarship.id))} onToggleSave={() => toggleSave("static", item.scholarship.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("static", item.scholarship.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-static-${item.scholarship.id}`} isFirstCard={index === 0} applicationStatus={view === "saved" ? applicationStatuses.get(savedKey("static", item.scholarship.id)) ?? "not-started" : undefined} onStatusChange={view === "saved" ? (status) => changeApplicationStatus("static", item.scholarship.id, status) : undefined} />
          : <CatalogueCard key={item.award.id} award={item.award} context={context} answers={catalogueAnswers[item.award.id] ?? {}} saved={savedKeys.has(savedKey("catalogue", item.award.id))} onToggleSave={() => toggleSave("catalogue", item.award.id)} deadlineText={deadlineText} actionHint={actionHint?.key === savedKey("catalogue", item.award.id) ? actionHint.type : undefined} isGlowing={glowingId === `card-catalogue-${item.award.id}`} isFirstCard={index === 0} applicationStatus={view === "saved" ? applicationStatuses.get(savedKey("catalogue", item.award.id)) ?? "not-started" : undefined} onStatusChange={view === "saved" ? (status) => changeApplicationStatus("catalogue", item.award.id, status) : undefined} />;
      })}</div>
      {orderedCards.length > 0 && pageCount > 1 && <nav className="scholarship-pagination" aria-label="Scholarship pages"><button type="button" disabled={activePage === 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage === pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button></nav>}
      {orderedCards.length === 0 && <div className="scholarship-page-empty"><CircleHelp size={20} /><h3>{view === "saved" ? "No saved scholarships yet" : "No routes in this view"}</h3><p>{view === "saved" ? "Tap the bookmark icon on any scholarship to save it here." : "Complete more scholarship-specific questions or adjust your search."}</p></div>}
      {view === "saved" && [...savedKeys].filter((key) => {
        const [kind, id] = key.split(":");
        if (kind === "static") return !scholarships.some((scholarship) => scholarship.id === id);
        return catalogueStatus === "ready" && catalogue.length > 0 && !catalogue.some((award) => award.id === id);
      }).map((key) => {
        const [kind, id] = key.split(":") as ["static" | "catalogue", string];
        return <div key={key} className="scholarship-save-unresolved"><p>QScout couldn&apos;t find this saved award ({id}) in today&apos;s catalogue. It may have been renamed or is temporarily unavailable.</p><button type="button" onClick={() => toggleSave(kind, id)}>Remove from saved</button></div>;
      })}
      <Link className="scholarship-page-edit" href="/scholarship">Edit general answers</Link>
    </section>
    <p className="scholarship-page-disclaimer">QScout’s eligibility summaries help you decide where to spend your time. Requirements, deadlines, and award amounts can change, so QScout labels anything that needs a final confirmation before you submit.</p>
  </main>;
}
