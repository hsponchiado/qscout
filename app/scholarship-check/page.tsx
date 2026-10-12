"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ExternalLink } from "lucide-react";
import Logo from "../components/Logo";
import { sourceSerif } from "../fonts";
import styles from "./eligibility.module.css";
import HowToApply from "../components/HowToApply";
import { howToApply, routeContext, routeGroups, type ApplicationType } from "../lib/application-guide";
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
  type EligibilityModel,
  type Requirement,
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
};

// Context line under the title. "No separate application" only for awards whose type is automatic.
const applicationWording: Record<ApplicationType, string> = {
  automatic: "No separate application",
  application: "Application required",
  nomination: "Nomination required",
  unknown: "Check the official page for how to apply",
};

// Set by /scholarships when it opens this page: Back then uses history.back(), keeping the list's URL state and ?award= panel.
// Kept after reading (marked `seen`) so a reload or Settings round-trip still links to the list, but only the first read
// history.back()s; later loads of this URL (reload, back from Settings) use a plain link to `from`.
const LIST_RETURN_KEY = "qscout-eligibility-return";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const headline: Record<Evaluation["status"], string> = {
  match: "Likely eligible",
  review: "Needs review",
  "not-eligible": "Doesn’t look eligible",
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
  // The result as of the last "Review eligibility" press; answers changed since then mark it stale (never silently re-evaluated).
  const [reviewed, setReviewed] = useState<{ evaluation: Evaluation; model: EligibilityModel | null; n: number } | null>(null);
  const [stale, setStale] = useState(false);
  // Questions the student answered this session stay on screen even when their answer equals the profile default,
  // so picking the default back never unmounts the fieldset (and focus) mid-interaction.
  const [touched, setTouched] = useState<Set<string>>(new Set());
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
        const flag = JSON.parse(window.sessionStorage.getItem(LIST_RETURN_KEY) ?? "null") as { from: string; to: string; seen?: boolean } | null;
        if (flag?.to === self) {
          found = { href: flag.from, back: !flag.seen && window.history.length > 1 };
          if (!flag.seen) window.sessionStorage.setItem(LIST_RETURN_KEY, JSON.stringify({ ...flag, seen: true }));
        }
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
    if (!touched.has(questionId)) setTouched(new Set(touched).add(questionId));
    if (reviewed) setStale(true);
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
  const isResolved = (question: ScholarshipQuestion) => !touched.has(question.id) && isResolvedFromProfile(answers[question.id], profileDefaults[question.id]);
  const resolvedQuestions = award?.questions.filter(isResolved) ?? [];
  const openQuestions = award?.questions.filter((question) => !isResolved(question)) ?? [];

  const answeredCount = openQuestions.filter((question) => answers[question.id]).length;
  const remaining = openQuestions.length - answeredCount;
  const complete = Boolean(award && openQuestions.length > 0 && answeredCount === openQuestions.length);
  // Every question answered from the profile: there is nothing left to ask, so show the verdict
  // straight away instead of a "Check eligibility" button with no inputs above it. Awards with no
  // questions at all are excluded -- an empty question list there means the award failed an earlier
  // hard condition, not that the student qualifies.
  const fullyResolved = Boolean(award && award.questions.length > 0 && openQuestions.length === 0);
  const evaluation = award ? award.evaluate(answers) : null;
  // No questions: show the live verdict, but never "Likely eligible" -- an empty question list means a
  // failed hard condition or only conditions QScout can't check, not a confirmed match.
  const noQuestions = Boolean(award && award.questions.length === 0);
  const live = evaluation && { evaluation: noQuestions && evaluation.status === "match" ? { ...evaluation, status: "review" as const } : evaluation, model, n: 0 };
  const result = fullyResolved || noQuestions ? live : reviewed;
  const isStale = stale && !!result && result === reviewed;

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
      {unanswered && <small className={styles.required}>Answer this question</small>}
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

  // Focus the first radio/select of a question (focus scrolls it into view).
  const focusQuestion = (questionId?: string) => {
    if (questionId) document.querySelector<HTMLElement>(`[data-question-id="${questionId}"] :is(input, select)`)?.focus();
  };

  const reviewEligibility = () => {
    setCheckAttempted(true);
    if (!award || !evaluation) return;
    const unanswered = openQuestions.filter((question) => !answers[question.id]);
    if (unanswered.length > 0) return focusQuestion(unanswered[0].id);
    setReviewed({ evaluation, model, n: (reviewed?.n ?? 0) + 1 });
    setStale(false);
    requestAnimationFrame(() => document.getElementById("assessment-title")?.focus());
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

  const showMaterials = !!result && !isStale && result.evaluation.status !== "not-eligible" && (award.kind === "static" || !!catalogueAward?.applicationRequired);
  const hint = checkAttempted && !complete ? `${plural(remaining, "question")} still ${remaining === 1 ? "needs" : "need"} an answer` : "";
  const hasMoreDetails = award.fullText.trim() !== award.description.trim() || (award.kind !== "static" && award.requirements.length > 0);
  // Automatic awards: conditions QScout can't check (unanswered ones are the questions above; with no
  // questions the assessment already lists them).
  const cannotCheck = noQuestions ? [] : model?.requirements.filter((requirement) => requirement.status === "cannot-assess") ?? [];
  const preferences = model?.preferences ?? [];
  const chosen = preferences.length > 0 && <div className={styles.reqGroup}><h3>How recipients are chosen</h3><p className={styles.note}>Selection criteria, not requirements; they don’t affect your result.</p><ul>{preferences.map((preference) => <li key={preference.signal}>{preference.label}<details className={styles.why}><summary>Published wording</summary><p>“{preference.evidence}”</p></details></li>)}</ul></div>;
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
          {award.kind !== "static" && award.requirements.length > 0 && <ul>{award.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul>}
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
            {likelyFit && award.questions.length === 0 && <p className={styles.note}>QScout has no questions for this award; check the official page for its conditions.</p>}
            {openQuestions.length > 0 && <div className={styles.questions}>{openQuestions.map(renderQuestion)}</div>}
            {award.questions.length > 0 && openQuestions.length === 0 && <p className={styles.note}>No questions left to answer here.</p>}
            {openQuestions.length > 0 && <div className={styles.saveState}>
              <p className={styles.saved} role="status">{saveStatus}</p>
              {userId && <p className={styles.note}>Answers here stay on this device; your profile and saved awards sync to your account.</p>}
            </div>}
            {openQuestions.length > 0 && <div className={styles.reviewRow}>
              <button className={styles.button} type="button" onClick={reviewEligibility}>Review eligibility</button>
              <p className={styles.hint} role="status">{hint}</p>
            </div>}
          </section>

          <section aria-labelledby="assessment-title">
            <h2 id="assessment-title" tabIndex={-1}>Your assessment</h2>
            {/* Keyed on the review count so every review remounts and is re-announced, even with the same status. */}
            <div aria-live="polite">{result
              ? <div key={result.n}>
                {isStale && <p className={styles.staleNote}>Your answers changed — review eligibility again</p>}
                <div className={`${styles.result} ${styles[result.evaluation.status]}${isStale ? ` ${styles.staleResult}` : ""}`}>
                <strong>{isStale && <span className={styles.srOnly}>Out of date: </span>}{headline[result.evaluation.status]}</strong>
                <span>{(award.kind === "static" || noQuestions) && `${result.evaluation.reason} `}{result.evaluation.status === "not-eligible" ? "This is guidance, not a final decision; the official page decides." : "Being eligible doesn’t guarantee an award; the official page decides."}</span>
              </div>
              </div>
              : <p className={styles.note}>Not reviewed yet.</p>}
            </div>
            {result && <div className={isStale ? styles.staleLists : undefined}>
              {result.model
                ? <>
                  <RequirementList title="Supported by your answers" items={result.model.requirements.filter((requirement) => requirement.status === "confirmed")} />
                  <RequirementList title="Still open" items={result.model.requirements.filter((requirement) => (requirement.status === "cannot-assess" && !(guide.type === "automatic" && !noQuestions)) || (requirement.status === "unanswered" && likelyFit))} />
                  <RequirementList title="Not met" items={result.model.requirements.filter((requirement) => requirement.status === "unmet")} />
                </>
                : award.requirements.length > 0 && <div className={styles.reqGroup}><h3>Award requirements</h3><ul>{award.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul></div>}
              <div className={styles.actions}>
                {result.evaluation.status === "not-eligible"
                  ? <Link className={styles.button} href={listReturn?.href ?? "/scholarships"}>Find other scholarships</Link>
                  : <button className={styles.button} type="button" onClick={() => document.getElementById("next-steps-title")?.focus()}>See next steps</button>}
                {openQuestions.length > 0 && <button className={styles.secondary} type="button" onClick={() => focusQuestion(openQuestions[0]?.id)}>Review my answers</button>}
              </div>
            </div>}
          </section>

          {/* The only place with application info and the page's one official-source link. */}
          <section aria-labelledby="next-steps-title" id="next-steps">
            <h2 id="next-steps-title" tabIndex={-1}>Next steps</h2>
            {guide.type === "automatic" && <>
              <p className={styles.lead}>No separate application is needed.</p>
              {chosen}
              <RequirementList title="Conditions to confirm" items={cannotCheck} />
            </>}
            {guide.type === "unknown" && <>
              <p className={styles.lead}>Check the official page for how to apply.</p>
              {guide.steps.length > 0 && <ul className={styles.plainList}>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ul>}
            </>}
            {(guide.type === "automatic" || guide.type === "unknown")
              ? <a className={styles.official} href={guide.destination.url} target="_blank" rel="noreferrer">{guide.destination.label} <ExternalLink size={14} aria-hidden /></a>
              : <>
                <HowToApply guide={guide} hideType showDocuments={showMaterials} routeInfo={guideSource ? routeContext(guideSource, groups) : null} />
                {showMaterials && award.kind === "catalogue" && guide.documents.length === 0 && <p className={styles.note}>This award’s published page doesn’t specify supporting materials beyond the application itself. Check the official page for full instructions.</p>}
              </>}
            {guide.type !== "automatic" && chosen}
            <p className={styles.note}>QScout isn’t affiliated with Queen’s. The official page decides eligibility.</p>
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
            <dl className={styles.facts}>{resolvedQuestions.map((question) => <div key={question.id}><dt>{question.label}</dt><dd>{question.options.find((option) => option.value === answers[question.id])?.label ?? answers[question.id]}</dd></div>)}</dl>
            <p className={styles.note}><Link href={`/settings?next=${encodeURIComponent(selfUrl)}`}>Edit in Settings</Link></p>
          </Panel>}
        </aside>
      </div>
    </div>
  </main>;
}

// Requirements under one heading; evidence stays collapsed like "Why we ask".
function RequirementList({ title, items }: { title?: string; items: Requirement[] }) {
  if (items.length === 0) return null;
  return <div className={styles.reqGroup}>
    {title && <h3>{title}</h3>}
    <ul>{items.map((requirement) => <li key={requirement.signal}>
      {requirement.label}
      {requirement.status === "cannot-assess" && <small>QScout can’t check this — confirm on the official page</small>}
      <details className={styles.why}><summary>Published wording</summary><p>“{requirement.evidence}”</p></details>
    </li>)}</ul>
  </div>;
}

// Aside section: a plain section beside the questions on desktop, a collapsed <details> below them on mobile.
function Panel({ wide, title, children }: { wide: boolean; title: string; children: ReactNode }) {
  return wide
    ? <section className={styles.panel}><h2>{title}</h2>{children}</section>
    : <details className={styles.panel}><summary>{title}</summary>{children}</details>;
}
