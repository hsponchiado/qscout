"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft, Check, ExternalLink, Sparkles } from "lucide-react";
import Logo from "../components/Logo";
import HowToApply from "../components/HowToApply";
import { applicationTypeLabel, howToApply, routeContext, routeGroups } from "../lib/application-guide";
import { awardFacts } from "../lib/award-facts";
import { getSupabaseClient, loadProfile, readJson } from "../lib/profile";
import { deriveStaticAnswers, isResolvedFromProfile, scholarships, type AnswerValue, type Evaluation, type ScholarshipQuestion } from "../lib/scholarships-data";
import {
  catalogueApplicationHint,
  catalogueEligibility,
  catalogueEvaluation,
  catalogueProfileDefaults,
  catalogueQuestions,
  catalogueRequirementSentences,
  emptyContext,
  initiallyLooksEligible,
  type CatalogueAward,
  type ScholarshipContext,
} from "../lib/catalogue-matching";

const AuroraBackground = dynamic(() => import("../components/AuroraBackground"), { ssr: false });

type ResolvedAward = {
  kind: "static" | "catalogue";
  id: string;
  label: string;
  title: string;
  summary: string;
  value: string;
  application: string;
  requirements: string[];
  questions: ScholarshipQuestion[];
  evaluate: (answers: Record<string, AnswerValue>) => Evaluation;
  sourceUrl?: string;
  sourceLabel?: string;
};

const requirementGroups = [
  { status: "confirmed", heading: "Confirmed" },
  { status: "unanswered", heading: "Still needed" },
  { status: "unmet", heading: "Not met" },
  { status: "cannot-assess", heading: "QScout can't check this" },
] as const;

// About one clause: the full sentence when short, else cut at the last comma/semicolon under 140 characters.
function excerpt(sentence: string) {
  if (sentence.length <= 140) return sentence;
  const head = sentence.slice(0, 139);
  const clause = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "));
  return `${clause > 60 ? head.slice(0, clause) : head.replace(/\s+\S*$/, "")}…`;
}

const officialScholarshipsUrl = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";

const statusCopy: Record<Evaluation["status"], { heading: string; detail: string; resultTitle: string; resultBody: string }> = {
  match: {
    heading: "Based on your answers, you appear eligible for this scholarship. Confirm the full requirements before applying.",
    detail: "QScout matched all of the conditions represented by these questions.",
    resultTitle: "Looks like you may be eligible",
    resultBody: "QScout matched all of the conditions represented by these questions.",
  },
  review: {
    heading: "Based on your answers, this scholarship needs a closer look before you can be sure.",
    detail: "At least one answer couldn’t be confirmed as a clear yes or no.",
    resultTitle: "This needs a closer look",
    resultBody: "QScout couldn’t confirm every condition from your answers.",
  },
  "not-eligible": {
    heading: "Based on your answers, this scholarship does not appear to match the key conditions.",
    detail: "At least one answer does not match the conditions represented by these questions.",
    resultTitle: "This may not be the right fit",
    resultBody: "At least one answer does not match the conditions represented by these questions.",
  },
};

export default function ScholarshipCheckPage() {
  const [kind, setKind] = useState<"static" | "catalogue" | null>(null);
  const [id, setId] = useState<string | null>(null);
  const [urlParsed, setUrlParsed] = useState(false);
  const [catalogue, setCatalogue] = useState<CatalogueAward[]>([]);
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [context, setContext] = useState<ScholarshipContext>(emptyContext);
  const [userId, setUserId] = useState<string | null>(null);
  const [manualAnswers, setManualAnswers] = useState<Record<string, string>>({});
  const [checkAttempted, setCheckAttempted] = useState(false);
  const [resultRevealed, setResultRevealed] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const parsedKind = params.get("kind") === "catalogue" ? "catalogue" : params.get("kind") === "static" ? "static" : null;
    setKind(parsedKind);
    setId(params.get("id"));
    setUrlParsed(true);
  }, []);

  useEffect(() => {
    if (kind === "catalogue") {
      fetch("/api/scholarships").then((response) => { if (!response.ok) throw new Error("Catalogue unavailable"); return response.json() as Promise<{ scholarships: CatalogueAward[]; fetchedAt: string }>; }).then((data) => { setCatalogue(data.scholarships); setCatalogueStatus("ready"); }).catch(() => setCatalogueStatus("offline"));
    }

    try {
      const storedProfile = window.sessionStorage.getItem("qscout-scholarship-profile");
      if (storedProfile) {
        const profile = JSON.parse(storedProfile) as Partial<ScholarshipContext>;
        setContext((current) => ({ ...current, ...profile, hasProfile: true, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
      }
    } catch { /* use the default context */ }

    const supabase = getSupabaseClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
  }, [kind]);

  useEffect(() => {
    if (!userId) return;
    loadProfile(userId).then((profile) => {
      if (!profile) return;
      setContext((current) => ({ ...current, ...profile, hasProfile: true, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
    });
  }, [userId]);

  const staticScholarship = kind === "static" && id ? scholarships.find((scholarship) => scholarship.id === id) ?? null : null;
  const groups = useMemo(() => routeGroups(catalogue), [catalogue]);
  const catalogueAward = kind === "catalogue" && id ? catalogue.find((award) => award.id === id) ?? null : null;

  const award: ResolvedAward | null = useMemo(() => {
    if (staticScholarship) {
      return {
        kind: "static",
        id: staticScholarship.id,
        label: staticScholarship.label,
        title: staticScholarship.title,
        summary: staticScholarship.summary,
        value: staticScholarship.value,
        application: staticScholarship.application,
        requirements: staticScholarship.requirements,
        questions: staticScholarship.questions,
        evaluate: staticScholarship.evaluate,
        sourceUrl: staticScholarship.sourceUrl,
        sourceLabel: staticScholarship.sourceLabel,
      };
    }
    if (catalogueAward) {
      const likelyEligible = initiallyLooksEligible(catalogueAward, context);
      const requirementSentences = catalogueRequirementSentences(catalogueAward);
      return {
        kind: "catalogue",
        id: catalogueAward.id,
        label: catalogueAward.section,
        title: catalogueAward.title,
        summary: requirementSentences.slice(0, 2).join(" "),
        value: awardFacts(catalogueAward).amountLabel,
        application: catalogueApplicationHint(catalogueAward),
        requirements: requirementSentences,
        questions: likelyEligible ? catalogueQuestions(catalogueAward) : [],
        evaluate: (currentAnswers) => catalogueEvaluation(catalogueAward, context, currentAnswers),
      };
    }
    return null;
  }, [staticScholarship, catalogueAward, context]);

  const profileDefaults: Record<string, AnswerValue> = useMemo(() => {
    // Nothing resolves from the profile until a real saved profile has loaded.
    if (!award || !context.hasProfile) return {};
    if (award.kind === "static" && staticScholarship) {
      const raw = deriveStaticAnswers(context)[staticScholarship.id] ?? {};
      const validOptionValues: Record<string, Set<string>> = Object.fromEntries(staticScholarship.questions.map((question) => [question.id, new Set(question.options.map((option) => option.value))]));
      return Object.fromEntries(Object.entries(raw).filter(([questionId, value]) => value && value !== "unsure" && validOptionValues[questionId]?.has(value)));
    }
    if (catalogueAward) return catalogueProfileDefaults(catalogueAward, context);
    return {};
  }, [award, staticScholarship, catalogueAward, context]);

  const answers: Record<string, string> = useMemo(() => ({ ...profileDefaults, ...manualAnswers }), [profileDefaults, manualAnswers]);

  const model = useMemo(() => (catalogueAward ? catalogueEligibility(catalogueAward, context, answers) : null), [catalogueAward, context, answers]);


  const storageKey = kind === "catalogue" ? "qscout-scholarship-catalogue-answers" : "qscout-scholarship-specific-answers";

  useEffect(() => {
    if (!award) return;
    const saved = readJson<Record<string, Record<string, string>>>(window.localStorage.getItem(storageKey) ?? window.sessionStorage.getItem(storageKey), {});
    setManualAnswers(saved[award.id] ?? {});
  }, [award?.id, storageKey]);

  useEffect(() => {
    if (!award) return;
    try {
      const stored = readJson<Record<string, Record<string, string>>>(window.localStorage.getItem(storageKey), {});
      const next = JSON.stringify({ ...stored, [award.id]: manualAnswers });
      window.localStorage.setItem(storageKey, next);
      window.sessionStorage.setItem(storageKey, next);
    } catch {
      // The page remains usable if browser storage is unavailable.
    }
  }, [manualAnswers, award, storageKey]);

  // A question the profile already answers is never shown again -- onboarding and Settings own
  // those answers, and re-asking them here is what made students abandon the check partway.
  const resolvedQuestions = useMemo(() => award?.questions.filter((question) => isResolvedFromProfile(answers[question.id], profileDefaults[question.id])) ?? [], [award, answers, profileDefaults]);
  const openQuestions = useMemo(() => award?.questions.filter((question) => !isResolvedFromProfile(answers[question.id], profileDefaults[question.id])) ?? [], [award, answers, profileDefaults]);

  const answeredCount = useMemo(() => openQuestions.filter((question) => answers[question.id]).length, [answers, openQuestions]);
  const complete = Boolean(award && openQuestions.length > 0 && answeredCount === openQuestions.length);
  // Every question answered from the profile: there is nothing left to ask, so show the verdict
  // straight away instead of a "Check eligibility" button with no inputs above it. Awards with no
  // questions at all are excluded -- an empty question list there means the award failed an earlier
  // hard condition, not that the student qualifies.
  const fullyResolved = Boolean(award && award.questions.length > 0 && openQuestions.length === 0);
  const showResult = resultRevealed || fullyResolved;
  const evaluation = award ? award.evaluate(answers) : null;

  const claimed = new Set(model?.requirements.map((requirement) => requirement.questionId));
  const orphanQuestions = award?.kind === "catalogue" ? openQuestions.filter((question) => !claimed.has(question.id)) : [];
  const guideSource = catalogueAward ?? staticScholarship;
  const guide = guideSource ? howToApply(guideSource) : null;
  const likelyFit = !catalogueAward || initiallyLooksEligible(catalogueAward, context);
  const shownEvidence = new Set<string>();

  const renderQuestion = (question: ScholarshipQuestion, showHelper: boolean) => {
    const unanswered = checkAttempted && !answers[question.id];
    return <label className={unanswered ? "unanswered" : ""} data-question-id={question.id} key={question.id}>{question.label}{showHelper && question.helper && <small>{question.helper}</small>}{unanswered && <small className="scholarship-check-required">Choose an answer to continue.</small>}<select className={unanswered ? "unanswered" : ""} value={answers[question.id] ?? ""} onChange={(event) => { setManualAnswers((current) => ({ ...current, [question.id]: event.target.value })); setResultRevealed(false); }}><option value="" disabled>Choose an answer</option>{question.options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>;
  };

  const checkEligibility = () => {
    setCheckAttempted(true);
    if (!award) return;
    const unanswered = openQuestions.filter((question) => !answers[question.id]);
    if (unanswered.length > 0) {
      setResultRevealed(false);
      document.querySelector(`[data-question-id="${unanswered[0].id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setResultRevealed(true);
  };

  const loading = !urlParsed || (kind === "catalogue" && catalogueStatus === "loading");
  const notFound = urlParsed && !loading && !award;

  if (loading) return <main className="scholarship-check-page"><AuroraBackground /><div className="scholarship-check-loading">Loading eligibility check…</div></main>;
  if (notFound) return <main className="scholarship-check-page"><AuroraBackground /><div className="scholarship-check-empty"><h1>Eligibility check unavailable</h1><p>Open the check from a scholarship card to answer its questions.</p><Link href="/scholarships">Back to scholarships</Link></div></main>;
  if (!award || !evaluation) return null;

  const showMaterials = showResult && evaluation.status !== "not-eligible" && (award.kind === "static" || !!catalogueAward?.applicationRequired);
  const statusClass = showResult ? evaluation.status : checkAttempted && !complete ? "incomplete" : "";
  const statusMessage = showResult ? statusCopy[evaluation.status].heading : checkAttempted && !complete ? "Please answer the highlighted questions before checking your eligibility." : "Answer each question, then check your eligibility.";

  return <main className="scholarship-check-page">
    <AuroraBackground />
    <div className="scholarship-check-top"><Link className="scholarship-check-back" href="/scholarships"><ArrowLeft size={16} />Back to scholarships</Link><Link href="/" aria-label="QScout home"><Logo /></Link></div>
    <section className="scholarship-check-hero"><p className="eyebrow">PERSONALIZED ELIGIBILITY CHECK</p><h1>Could this funding fit?</h1><p>Answer the questions for this scholarship. Your progress saves automatically as you go. Your profile and saved scholarships sync to your account; eligibility answers are saved on this device.</p></section>
    <section className="scholarship-check-card" aria-labelledby="check-title">
      <div className="scholarship-check-heading"><div><span className="scholarship-page-label">{award.label}</span><h2 id="check-title">{award.title}</h2><p>{award.summary}</p></div>{openQuestions.length > 0 && <span className="scholarship-check-count">{answeredCount}/{openQuestions.length} answered</span>}</div>
      <div className="scholarship-check-meta"><span><b>Value:</b> {award.value}</span><span><b>Application:</b> {award.application}</span></div>
      <div className={`scholarship-check-status ${statusClass}`}><Sparkles size={16} /><span>{statusMessage}</span></div>
      {model && award.kind === "catalogue" ? <div className="scholarship-check-groups">
        {requirementGroups.map(({ status, heading }) => {
          const items = model.requirements.filter((requirement) => requirement.status === status);
          // No questions means the award failed an earlier hard condition; nothing here is answerable.
          if (items.length === 0 || (status === "unanswered" && !likelyFit)) return null;
          return <section className={`scholarship-check-group ${status}`} key={status} aria-label={heading}><h3>{heading}</h3><ul>{items.map((requirement) => {
            const question = openQuestions.find((candidate) => candidate.id === requirement.questionId);
            const firstUse = !shownEvidence.has(requirement.evidence);
            shownEvidence.add(requirement.evidence);
            const short = excerpt(requirement.evidence);
            return <li key={requirement.signal}>
              <b>{requirement.label}</b>
              {firstUse && <div className="scholarship-check-evidence">“{short}”{short !== requirement.evidence && <details><summary>Show published wording</summary><p>{requirement.evidence}</p></details>}</div>}
              {question && <div className="scholarship-check-questions">{renderQuestion(question, false)}</div>}
            </li>;
          })}</ul></section>;
        })}
        {!likelyFit && <p className="scholarship-check-note">Based on your profile this award doesn’t look like a likely fit, so QScout isn’t asking further questions.</p>}
        {likelyFit && award.questions.length === 0 && <p className="scholarship-check-note">QScout has no questions for this award; check the official page for these conditions.</p>}
        {orphanQuestions.length > 0 && <section className="scholarship-check-group unanswered" aria-label="Other questions"><h3>Other questions</h3><div className="scholarship-check-questions">{orphanQuestions.map((question) => renderQuestion(question, true))}</div></section>}
        {model.preferences.length > 0 && <section className="scholarship-check-group preferences" aria-label="How recipients are chosen"><h3>How recipients are chosen</h3><p>These are selection criteria, not requirements. They do not affect your result.</p><ul>{model.preferences.map((preference) => <li key={preference.signal}><b>{preference.label}</b></li>)}</ul></section>}
      </div> : openQuestions.length > 0 && <div className="scholarship-check-questions">{openQuestions.map((question) => renderQuestion(question, true))}</div>}
      {resolvedQuestions.length > 0 && <p className="scholarship-check-note"><Check size={14} />{resolvedQuestions.length === 1 ? "One question was" : `${resolvedQuestions.length} questions were`} answered from your profile. <Link href="/settings">Update in Settings</Link></p>}
      {openQuestions.length > 0 && <button className="scholarship-check-button" type="button" onClick={checkEligibility}>{resultRevealed ? "Check again" : "Check eligibility"}<Sparkles size={15} /></button>}
      {showResult && <div className={`scholarship-check-result ${evaluation.status}`}><strong>{statusCopy[evaluation.status].resultTitle}</strong><span>{statusCopy[evaluation.status].resultBody} Always review the official award requirements before applying.</span></div>}
      {guide && <section className="how-to-apply-section" aria-labelledby="how-to-apply-title"><h3 id="how-to-apply-title">How to apply: {applicationTypeLabel[guide.type]}</h3><HowToApply guide={guide} showDocuments={showMaterials} routeInfo={guideSource ? routeContext(guideSource, groups) : null} />
        {showMaterials && award.kind === "catalogue" && guide.documents.length === 0 && <p>This award’s published page doesn’t specify supporting materials beyond the application itself. Check the official page for full instructions.</p>}
      </section>}
      <details className="scholarship-check-requirements"><summary>Requirements shown in QScout</summary><ul>{award.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul></details>
      <div className="scholarship-check-actions"><a className="scholarship-official-link" href={guide?.destination.url ?? award.sourceUrl ?? officialScholarshipsUrl} target="_blank" rel="noreferrer">{guide?.destination.label ?? award.sourceLabel ?? "View official Queen’s scholarship page"} <ExternalLink size={14} /></a><Link className="scholarship-check-return" href="/scholarships">Return to my matches <ArrowLeft size={14} /></Link></div>
      <p className="scholarship-check-note"><Check size={14} />Your answers are saved automatically on this device.</p>
    </section>
  </main>;
}
