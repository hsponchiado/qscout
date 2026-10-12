"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ExternalLink } from "lucide-react";
import Logo from "../components/Logo";
import { sourceSerif } from "../fonts";
import styles from "./eligibility.module.css";
import HowToApply from "../components/HowToApply";
import RequirementGroups from "../components/RequirementGroups";
import { applicationTypeLabel, howToApply, routeContext, routeGroups, type ApplicationType } from "../lib/application-guide";
import { awardFacts } from "../lib/award-facts";
import { getSupabaseClient, loadProfile, readJson } from "../lib/profile";
import { isResolvedFromProfile, scholarships, staticProfileDefaults, staticQuestionBasis, type AnswerValue, type Evaluation, type ScholarshipQuestion } from "../lib/scholarships-data";
import {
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

type ResolvedAward = {
  kind: "static" | "catalogue";
  id: string;
  title: string;
  /** First published summary sentence; `fullText`/`requirements` hold the rest for "Full award details". */
  description: string;
  fullText: string;
  requirements: string[];
  questions: ScholarshipQuestion[];
  evaluate: (answers: Record<string, AnswerValue>) => Evaluation;
  sourceUrl?: string;
  sourceLabel?: string;
};

const officialScholarshipsUrl = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";

// Context line under the title. "No separate application" only for awards whose type is automatic.
const applicationWording: Record<ApplicationType, string> = {
  automatic: "No separate application",
  application: "Application required",
  nomination: "Nomination required",
  unknown: "Check the official page for how to apply",
};

// Set by /scholarships when it opens this page: Back then uses history.back(), keeping the list's URL state and ?award= panel.
// Consumed on read, so a later visit to the same award (from elsewhere) never history.back()s to the wrong page.
const LIST_RETURN_KEY = "qscout-eligibility-return";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const statusCopy: Record<Evaluation["status"], { resultTitle: string; resultBody: string }> = {
  match: {
    resultTitle: "Looks like you may be eligible",
    resultBody: "QScout matched all of the conditions represented by these questions.",
  },
  review: {
    resultTitle: "This needs a closer look",
    resultBody: "QScout couldn’t confirm every condition from your answers.",
  },
  "not-eligible": {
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
  const [listReturn, setListReturn] = useState<{ href: string; back: boolean } | null>(null);
  const listReturnRead = useRef<{ href: string; back: boolean } | null | undefined>(undefined);
  const [selfUrl, setSelfUrl] = useState("");
  const [saveStatus, setSaveStatus] = useState("");
  const [wide, setWide] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const parsedKind = params.get("kind") === "catalogue" ? "catalogue" : params.get("kind") === "static" ? "static" : null;
    setKind(parsedKind);
    setId(params.get("id"));
    setUrlParsed(true);

    const self = window.location.pathname + window.location.search;
    setSelfUrl(self);

    // Came from the list: in-app (flag set by /scholarships for this exact URL -> history.back()) or a
    // full load (same-origin referrer -> plain link to that list URL). The ref keeps the consumed flag
    // across React's dev double-run of this effect.
    if (listReturnRead.current === undefined) {
      let found: { href: string; back: boolean } | null = null;
      try {
        const flag = JSON.parse(window.sessionStorage.getItem(LIST_RETURN_KEY) ?? "null") as { from: string; to: string } | null;
        window.sessionStorage.removeItem(LIST_RETURN_KEY);
        if (flag?.to === self) found = { href: flag.from, back: window.history.length > 1 };
      } catch { /* storage unavailable */ }
      try {
        const referrer = document.referrer ? new URL(document.referrer) : null;
        if (!found && referrer?.origin === window.location.origin && referrer.pathname === "/scholarships") found = { href: referrer.pathname + referrer.search, back: false };
      } catch { /* malformed referrer */ }
      listReturnRead.current = found;
    }
    setListReturn(listReturnRead.current);

    const query = window.matchMedia("(min-width: 901px)");
    const onQuery = () => setWide(query.matches);
    onQuery();
    query.addEventListener("change", onQuery);
    return () => query.removeEventListener("change", onQuery);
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
        title: staticScholarship.title,
        description: staticScholarship.summary.split(/(?<=[.!?])\s+/)[0] ?? "",
        fullText: staticScholarship.summary,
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
        title: catalogueAward.title,
        description: requirementSentences[0] ?? "",
        fullText: catalogueAward.details,
        requirements: [],
        questions: likelyEligible ? catalogueQuestions(catalogueAward) : [],
        evaluate: (currentAnswers) => catalogueEvaluation(catalogueAward, context, currentAnswers),
      };
    }
    return null;
  }, [staticScholarship, catalogueAward, context]);

  const profileDefaults: Record<string, AnswerValue> = useMemo(() => {
    // Nothing resolves from the profile until a real saved profile has loaded.
    if (!award || !context.hasProfile) return {};
    if (award.kind === "static" && staticScholarship) return staticProfileDefaults(staticScholarship, context);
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

  // Only the student's own answers are written (never profile defaults), and only when they change one.
  const setAnswer = (questionId: string, value: string) => {
    if (!award) return;
    const next = { ...manualAnswers, [questionId]: value };
    setManualAnswers(next);
    setResultRevealed(false);
    try {
      const stored = readJson<Record<string, Record<string, string>>>(window.localStorage.getItem(storageKey), {});
      const json = JSON.stringify({ ...stored, [award.id]: next });
      window.localStorage.setItem(storageKey, json);
      window.sessionStorage.setItem(storageKey, json);
      setSaveStatus("Saved on this device");
    } catch {
      setSaveStatus("Couldn’t save on this device; answers will reset when you leave.");
    }
  };

  // A question the profile already answers is never shown again -- onboarding and Settings own
  // those answers, and re-asking them here is what made students abandon the check partway.
  const resolvedQuestions = useMemo(() => award?.questions.filter((question) => isResolvedFromProfile(answers[question.id], profileDefaults[question.id])) ?? [], [award, answers, profileDefaults]);
  const openQuestions = useMemo(() => award?.questions.filter((question) => !isResolvedFromProfile(answers[question.id], profileDefaults[question.id])) ?? [], [award, answers, profileDefaults]);

  const answeredCount = useMemo(() => openQuestions.filter((question) => answers[question.id]).length, [answers, openQuestions]);
  const remaining = openQuestions.length - answeredCount;
  const complete = Boolean(award && openQuestions.length > 0 && answeredCount === openQuestions.length);
  // Every question answered from the profile: there is nothing left to ask, so show the verdict
  // straight away instead of a "Check eligibility" button with no inputs above it. Awards with no
  // questions at all are excluded -- an empty question list there means the award failed an earlier
  // hard condition, not that the student qualifies.
  const fullyResolved = Boolean(award && award.questions.length > 0 && openQuestions.length === 0);
  const showResult = resultRevealed || fullyResolved;
  const evaluation = award ? award.evaluate(answers) : null;

  const guideSource = catalogueAward ?? staticScholarship;
  const guide = guideSource ? howToApply(guideSource) : null;
  const facts = guideSource ? awardFacts(guideSource) : null;
  const likelyFit = !catalogueAward || initiallyLooksEligible(catalogueAward, context);

  // "Why we ask": only published (catalogue evidence) or hand-verified (static requirement line) text.
  const whyWeAsk = (question: ScholarshipQuestion) => staticScholarship
    ? staticQuestionBasis(staticScholarship, question.id)
    : model?.requirements.find((requirement) => requirement.questionId === question.id)?.evidence;

  const renderQuestion = (question: ScholarshipQuestion) => {
    const unanswered = checkAttempted && !answers[question.id];
    const why = whyWeAsk(question);
    const legendId = `${question.id}-legend`;
    return <fieldset className={`${styles.question}${unanswered ? ` ${styles.unanswered}` : ""}`} data-question-id={question.id} key={question.id}>
      <legend id={legendId}>{question.label}</legend>
      {/* Catalogue helpers just repeat the published sentence, which "Why we ask" already shows. */}
      {award?.kind === "static" && question.helper && <small>{question.helper}</small>}
      {unanswered && <small className={styles.required}>Choose an answer to continue.</small>}
      {question.options.length <= 5
        ? <div className={styles.choices}>{question.options.map((option) => {
          const checked = answers[question.id] === option.value;
          return <label className={styles.choice} key={option.value}>
            <input type="radio" name={question.id} value={option.value} checked={checked} onChange={() => setAnswer(question.id, option.value)} />
            <span>{option.label}</span>
            {checked && <Check size={16} aria-hidden />}
          </label>;
        })}</div>
        : <select aria-labelledby={legendId} value={answers[question.id] ?? ""} onChange={(event) => setAnswer(question.id, event.target.value)}><option value="" disabled>Choose an answer</option>{question.options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select>}
      {why && <details className={styles.why}><summary>Why we ask</summary><p>{award?.kind === "catalogue" ? "Published wording" : "Award requirement"}: “{why}”</p></details>}
    </fieldset>;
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

  const backToList = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!listReturn?.back) return;
    event.preventDefault();
    window.history.back();
  };

  const loading = !urlParsed || (kind === "catalogue" && catalogueStatus === "loading");
  const notFound = urlParsed && !loading && !award;

  if (loading) return <main className={styles.page}><p className={styles.message} role="status">Loading eligibility check…</p></main>;
  if (notFound) return <main className={styles.page}><div className={styles.message}><h1 className={`${sourceSerif.className} ${styles.title}`}>Eligibility check unavailable</h1><p>Open the check from a scholarship to answer its questions.</p><Link className={styles.back} href="/scholarships"><ArrowLeft size={16} />Back to scholarships</Link></div></main>;
  if (!award || !evaluation || !guide || !facts) return null;

  const showMaterials = showResult && evaluation.status !== "not-eligible" && (award.kind === "static" || !!catalogueAward?.applicationRequired);
  const hint = checkAttempted && !complete && !showResult ? "Please answer the highlighted questions before checking your eligibility." : "";
  const hasMoreDetails = award.requirements.length > 0 || award.fullText.trim() !== award.description.trim();
  const officialUrl = guide.destination.url ?? award.sourceUrl ?? officialScholarshipsUrl;
  const deadline = <>{facts.deadline.status}{facts.deadline.label !== facts.deadline.status && <> · {facts.deadline.label}</>}</>;

  return <main className={styles.page}>
    <div className={styles.inner}>
      <nav className={styles.topBar} aria-label="Eligibility check">
        <Link className={styles.back} href={listReturn?.href ?? "/scholarships"} onClick={backToList}><ArrowLeft size={16} />Back to scholarships</Link>
        <Link className={styles.mark} href="/" aria-label="QScout home"><Logo /></Link>
      </nav>

      <header className={styles.header}>
        <h1 className={`${sourceSerif.className} ${styles.title}`}>{award.title}</h1>
        <p className={styles.context}>Eligibility check · {applicationWording[guide.type]}</p>
        {!wide && <p className={styles.mobileFacts}>{facts.amountLabel} · {deadline}</p>}
        {award.description && <p className={styles.description}>{award.description}</p>}
        {hasMoreDetails && <details className={styles.disclosure}><summary>Full award details</summary>
          <p>{award.fullText}</p>
          {award.requirements.length > 0 && <ul>{award.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>}
        </details>}
      </header>

      <div className={styles.layout}>
        <div className={styles.main}>
          <section aria-labelledby="questions-title">
            <div className={styles.sectionHead}>
              <h2 id="questions-title">Questions</h2>
              {award.questions.length > 0 && <span className={styles.count}>{[resolvedQuestions.length > 0 && `${plural(resolvedQuestions.length, "answer")} from your profile`, remaining > 0 ? `${plural(remaining, "question")} remaining` : "All questions answered"].filter(Boolean).join(" · ")}</span>}
            </div>
            {!likelyFit && <p className={styles.note}>Based on your profile this award doesn’t look like a likely fit, so QScout isn’t asking further questions.</p>}
            {likelyFit && award.questions.length === 0 && <p className={styles.note}>QScout has no questions for this award; check the official page for these conditions.</p>}
            {openQuestions.length > 0 && <div className={styles.questions}>{openQuestions.map(renderQuestion)}</div>}
            {award.questions.length > 0 && openQuestions.length === 0 && <p className={styles.note}>No questions left to answer here.</p>}
            {openQuestions.length > 0 && <div className={styles.saveState}>
              <p className={styles.saved} role="status">{saveStatus}</p>
              {userId && <p className={styles.note}>Answers here stay on this device; your profile and saved awards sync to your account.</p>}
            </div>}
            {openQuestions.length > 0 && <button className={styles.button} type="button" onClick={checkEligibility}>{resultRevealed ? "Check again" : "Check eligibility"}</button>}
            <p className={styles.hint} role="status">{hint}</p>
          </section>

          {/* Assessment: Task 3 replaces this with the full assessment states. */}
          <section aria-labelledby="assessment-title">
            <h2 id="assessment-title">Assessment</h2>
            <div aria-live="polite">{showResult
              ? <div className={`${styles.result} ${styles[evaluation.status]}`}><strong>{statusCopy[evaluation.status].resultTitle}</strong><span>{statusCopy[evaluation.status].resultBody} Always review the official award requirements before applying.</span></div>
              : openQuestions.length > 0 && <p className={styles.note}>Answer the questions above, then check your eligibility.</p>}</div>
            {/* Requirement status lives here (not around the questions) so a question never remounts under
                a different group mid-answer, which dropped keyboard focus on radios. */}
            {model && <div className="scholarship-check-groups">
              <RequirementGroups model={model} likelyFit={likelyFit} />
              {model.preferences.length > 0 && <section className="scholarship-check-group preferences" aria-label="How recipients are chosen"><h3>How recipients are chosen</h3><p>These are selection criteria, not requirements. They do not affect your result.</p><ul>{model.preferences.map((preference) => <li key={preference.signal}><b>{preference.label}</b></li>)}</ul></section>}
            </div>}
          </section>

          {/* Next steps: Task 3 tailors this by application type. */}
          <section aria-labelledby="next-steps-title">
            <h2 id="next-steps-title">Next steps</h2>
            <p className={styles.subhead}>How to apply: {applicationTypeLabel[guide.type]}</p>
            <HowToApply guide={guide} showDocuments={showMaterials} routeInfo={guideSource ? routeContext(guideSource, groups) : null} />
            {showMaterials && award.kind === "catalogue" && guide.documents.length === 0 && <p className={styles.note}>This award’s published page doesn’t specify supporting materials beyond the application itself. Check the official page for full instructions.</p>}
          </section>
        </div>

        <aside className={styles.aside} aria-label="Award summary">
          <Panel wide={wide} title="Award facts">
            <dl className={styles.facts}>
              <div><dt>Amount</dt><dd>{facts.amountLabel}</dd></div>
              <div><dt>Deadline</dt><dd>{deadline}{facts.deadline.others && <> · Other cycles: {facts.deadline.others}</>}{facts.deadline.note && <> · {facts.deadline.note}</>}</dd></div>
            </dl>
            <p className={styles.note}>{facts.provenance}.{!facts.deadline.verified && facts.deadline.date && " Confirm the date on the official page before you apply."}</p>
          </Panel>
          {/* Only a real saved profile resolves questions, so guests never get this panel. */}
          {resolvedQuestions.length > 0 && <Panel wide={wide} title="From your profile">
            <dl className={styles.facts}>{resolvedQuestions.map((question) => <div key={question.id}><dt>{question.label}</dt><dd>{question.options.find((option) => option.value === answers[question.id])?.label}</dd></div>)}</dl>
            <p className={styles.note}><Link href={`/settings?next=${encodeURIComponent(selfUrl)}`}>Edit in Settings</Link></p>
          </Panel>}
          <Panel wide={wide} title="Official source">
            <a className={styles.official} href={officialUrl} target="_blank" rel="noreferrer">{guide.destination.label ?? award.sourceLabel ?? "View official Queen’s scholarship page"} <ExternalLink size={14} aria-hidden /></a>
            <p className={styles.note}>QScout isn’t affiliated with Queen’s. The official page decides eligibility.</p>
          </Panel>
        </aside>
      </div>
    </div>
  </main>;
}

// Aside section: a plain section beside the questions on desktop, a collapsed <details> below them on mobile.
function Panel({ wide, title, children }: { wide: boolean; title: string; children: ReactNode }) {
  return wide
    ? <section className={styles.panel}><h2>{title}</h2>{children}</section>
    : <details className={styles.panel}><summary>{title}</summary>{children}</details>;
}
