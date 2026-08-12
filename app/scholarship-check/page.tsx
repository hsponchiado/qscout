"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ExternalLink, Sparkles } from "lucide-react";
import SilkBackground from "../components/SilkBackground";
import Logo from "../components/Logo";

type Question = {
  id: string;
  label: string;
  helper?: string;
  options: { value: string; label: string }[];
};

type CheckAward = {
  kind: "static" | "catalogue";
  id: string;
  label: string;
  title: string;
  summary: string;
  value: string;
  application: string;
  requirements: string[];
  questions: Question[];
};

const officialScholarshipsUrl = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";

function readJson<T>(value: string | null, fallback: T) {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export default function ScholarshipCheckPage() {
  const [award, setAward] = useState<CheckAward | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [checkAttempted, setCheckAttempted] = useState(false);
  const [eligibilityResult, setEligibilityResult] = useState<"eligible" | "not-eligible" | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const title = params.get("title");
    const id = params.get("id");
    if (!title || !id) {
      setLoaded(true);
      return;
    }

    const parsedAward: CheckAward = {
      kind: params.get("kind") === "catalogue" ? "catalogue" : "static",
      id,
      label: params.get("label") ?? "Scholarship",
      title,
      summary: params.get("summary") ?? "Review the scholarship details and answer the questions below.",
      value: params.get("value") ?? "See award details",
      application: params.get("application") ?? "Review the application instructions before submitting.",
      requirements: readJson<string[]>(params.get("requirements"), []),
      questions: readJson<Question[]>(params.get("questions"), []),
    };
    const storageKey = parsedAward.kind === "catalogue" ? "qscout-scholarship-catalogue-answers" : "qscout-scholarship-specific-answers";
    const saved = readJson<Record<string, Record<string, string>>>(window.localStorage.getItem(storageKey), {});
    setAward(parsedAward);
    setAnswers(saved[parsedAward.id] ?? {});
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!award) return;
    const storageKey = award.kind === "catalogue" ? "qscout-scholarship-catalogue-answers" : "qscout-scholarship-specific-answers";
    try {
      const stored = readJson<Record<string, Record<string, string>>>(window.localStorage.getItem(storageKey), {});
      const next = JSON.stringify({ ...stored, [award.id]: answers });
      window.localStorage.setItem(storageKey, next);
      window.sessionStorage.setItem(storageKey, next);
    } catch {
      // The page remains usable if browser storage is unavailable.
    }
  }, [answers, award]);

  const answeredCount = useMemo(() => award?.questions.filter((question) => answers[question.id]).length ?? 0, [answers, award]);
  const complete = Boolean(award && award.questions.length > 0 && answeredCount === award.questions.length);
  const hasNoAnswer = Boolean(award?.questions.some((question) => answers[question.id] === "no"));

  const checkEligibility = () => {
    setCheckAttempted(true);
    if (!award) return;
    const unanswered = award.questions.filter((question) => !answers[question.id]);
    if (unanswered.length > 0) {
      setEligibilityResult(null);
      document.querySelector(`[data-question-id="${unanswered[0].id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setEligibilityResult(hasNoAnswer ? "not-eligible" : "eligible");
  };

  if (!loaded) return <main className="scholarship-check-page"><SilkBackground speed={5} scale={1} color="#9D1939" noiseIntensity={1.5} rotation={0} /><div className="scholarship-check-loading">Loading eligibility check…</div></main>;
  if (!award) return <main className="scholarship-check-page"><SilkBackground speed={5} scale={1} color="#9D1939" noiseIntensity={1.5} rotation={0} /><div className="scholarship-check-empty"><h1>Eligibility check unavailable</h1><p>Open the check from a scholarship card to answer its questions.</p><Link href="/scholarships">Back to scholarships</Link></div></main>;

  return <main className="scholarship-check-page">
    <SilkBackground speed={5} scale={1} color="#9D1939" noiseIntensity={1.5} rotation={0} />
    <div className="scholarship-check-top"><Link className="scholarship-check-back" href="/scholarships"><ArrowLeft size={16} />Back to scholarships</Link><Logo /></div>
    <section className="scholarship-check-hero"><p className="eyebrow">PERSONALIZED ELIGIBILITY CHECK</p><h1>Could this funding fit?</h1><p>Answer the questions for this scholarship. Your progress saves automatically as you go.</p></section>
    <section className="scholarship-check-card" aria-labelledby="check-title">
      <div className="scholarship-check-heading"><div><span className="scholarship-page-label">{award.label}</span><h2 id="check-title">{award.title}</h2><p>{award.summary}</p></div><span className="scholarship-check-count">{answeredCount}/{award.questions.length} answered</span></div>
      <div className="scholarship-check-meta"><span><b>Value:</b> {award.value}</span><span><b>Application:</b> {award.application}</span></div>
      <div className={`scholarship-check-status ${eligibilityResult === "eligible" ? "success" : eligibilityResult === "not-eligible" ? "caution" : checkAttempted && !complete ? "incomplete" : ""}`}><Sparkles size={16} /><span>{eligibilityResult === "eligible" ? "Based on your answers, you appear eligible for this scholarship. Confirm the full requirements before applying." : eligibilityResult === "not-eligible" ? "Based on your answers, this scholarship does not appear to match the key conditions." : checkAttempted && !complete ? "Please answer the highlighted questions before checking your eligibility." : "Answer each question, then check your eligibility."}</span></div>
      <div className="scholarship-check-questions">{award.questions.map((question) => { const unanswered = checkAttempted && !answers[question.id]; return <label className={unanswered ? "unanswered" : ""} data-question-id={question.id} key={question.id}>{question.label}{question.helper && <small>{question.helper}</small>}{unanswered && <small className="scholarship-check-required">Choose an answer to continue.</small>}<select className={unanswered ? "unanswered" : ""} value={answers[question.id] ?? ""} onChange={(event) => { setAnswers((current) => ({ ...current, [question.id]: event.target.value })); setEligibilityResult(null); }}><option value="" disabled>Choose an answer</option>{question.options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>; })}</div>
      <button className="scholarship-check-button" type="button" onClick={checkEligibility}>{eligibilityResult ? "Check again" : "Check eligibility"}<Sparkles size={15} /></button>
      {eligibilityResult && <div className={`scholarship-check-result ${eligibilityResult}`}><strong>{eligibilityResult === "eligible" ? "Looks like you may be eligible" : "This may not be the right fit"}</strong><span>{eligibilityResult === "eligible" ? "QScout matched all of the conditions represented by these questions." : "At least one answer does not match the conditions represented by these questions."} Always review the official award requirements before applying.</span></div>}
      <details className="scholarship-check-requirements"><summary>Requirements shown in QScout</summary><ul>{award.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}</ul></details>
      <div className="scholarship-check-actions"><a className="scholarship-official-link" href={officialScholarshipsUrl} target="_blank" rel="noreferrer">View official Queen&apos;s scholarship page <ExternalLink size={14} /></a><Link className="scholarship-check-return" href="/scholarships">Return to my matches <ArrowLeft size={14} /></Link></div>
      <p className="scholarship-check-note"><Check size={14} />Your answers are saved automatically on this device.</p>
    </section>
  </main>;
}
