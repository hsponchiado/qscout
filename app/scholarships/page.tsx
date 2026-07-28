"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Sparkles } from "lucide-react";

type ScholarshipAnswers = {
  studyStage: "current-undergrad" | "entering-undergrad" | "graduate";
  financialNeed: "yes" | "no" | "unsure";
  residency: "canadian" | "us" | "international" | "unsure";
  academicStanding: "strong" | "other" | "unsure";
  specialGroup: "none" | "indigenous" | "black-racialized" | "disability";
  athlete: "yes" | "no";
};

const defaultAnswers: ScholarshipAnswers = {
  studyStage: "current-undergrad",
  financialNeed: "unsure",
  residency: "unsure",
  academicStanding: "unsure",
  specialGroup: "none",
  athlete: "no",
};

function scholarshipRecommendations(answers: ScholarshipAnswers) {
  const routes: { title: string; reason: string; url: string; label: string }[] = [];
  const undergrad = answers.studyStage !== "graduate";
  const needPossible = answers.financialNeed !== "no";

  if (answers.studyStage === "current-undergrad" && needPossible) routes.push({ title: "Queen’s General Bursary", label: "Need-based funding", reason: "A strong starting point for current undergraduates who may have demonstrated financial need. Government student-aid assessment may also be required.", url: "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/general-bursary" });
  if (answers.studyStage === "entering-undergrad" && needPossible) routes.push({ title: "Undergraduate admission bursaries", label: "Entering students", reason: "Admission bursaries are designed for students entering first-year undergraduate studies and are assessed through the Financial Aid and Awards Profile in SOLUS.", url: "https://www.queensu.ca/registrar/financial-aid/application-required/future-students/admission-bursaries" });
  if (answers.studyStage === "entering-undergrad" && needPossible && answers.specialGroup !== "none") routes.push({ title: "Commitment Bursary", label: "Equity-focused", reason: "This route is for entering first-year students who self-identify with an underserved or underrepresented group and demonstrate financial need.", url: "https://www.queensu.ca/registrar/financial-aid/application-required/future-students/admission-bursaries" });
  if (undergrad && answers.academicStanding !== "other") routes.push({ title: "Automatic undergraduate awards", label: "Merit-based", reason: "Queen’s automatically considers eligible students for some grades-based admission or in-course awards, so check SOLUS and your faculty notifications.", url: "https://www.queensu.ca/registrar/financial-aid" });
  if (answers.studyStage === "graduate" && answers.academicStanding !== "other") routes.push({ title: "Ontario Graduate Scholarship (OGS)", label: "Graduate funding", reason: "OGS is a merit-based graduate scholarship. Queen’s lists a first-class/A- academic minimum for the applicable study stage.", url: "https://www.queensu.ca/grad-postdoc/grad-studies/funding/ontario-graduate-scholarship" });
  if (answers.athlete === "yes" && answers.studyStage === "current-undergrad") routes.push({ title: "Athletic scholarships and bursaries", label: "Varsity athletes", reason: "Upper-year students participating on a Queen’s inter-university team may be eligible for athletic awards.", url: "https://www.queensu.ca/registrar/financial-aid/specific-students" });
  if (answers.residency === "international" || answers.residency === "us") routes.push({ title: "International and U.S. student financial aid", label: "Residency-specific", reason: "Citizenship and residency can change which awards you can apply for, so start with Queen’s international/U.S. funding guidance.", url: "https://www.queensu.ca/registrar/financial-aid" });
  return routes;
}

export default function ScholarshipMatchesPage() {
  const [answers, setAnswers] = useState<ScholarshipAnswers>(defaultAnswers);

  useEffect(() => {
    const stored = window.sessionStorage.getItem("qscout-scholarship-answers");
    if (!stored) return;
    try { setAnswers({ ...defaultAnswers, ...JSON.parse(stored) }); } catch { /* use defaults */ }
  }, []);

  const matches = scholarshipRecommendations(answers);

  return <main className="scholarship-page">
    <div className="scholarship-page-top"><Link className="scholarship-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><img src="/qscout-logo.png" alt="QScout" /></div>
    <section className="scholarship-page-hero"><p className="eyebrow">BUILT FOR QUEEN&apos;S STUDENTS • SCHOLARSHIP MATCHES</p><h1>Your funding shortlist<span>✦</span></h1><p>We used your answers to organize the Queen&apos;s funding routes most likely to be relevant to you. Always confirm the current eligibility rules on the official page.</p></section>
    <section className="scholarship-page-card" aria-labelledby="matches-title">
      <div className="scholarship-page-card-heading"><div><p className="type">PERSONALIZED OPTIONS</p><h2 id="matches-title">Start with these {matches.length} routes</h2></div><div className="scholarship-page-badge"><Sparkles size={16} />Tailored to your answers</div></div>
      <div className="scholarship-page-list">{matches.length > 0 ? matches.map((match, index) => <a className="scholarship-page-option" href={match.url} target="_blank" rel="noreferrer" key={match.title}><span className="scholarship-page-number">{String(index + 1).padStart(2, "0")}</span><div><span className="scholarship-page-label">{match.label}</span><h3>{match.title}</h3><p>{match.reason}</p></div><ExternalLink size={17} /></a>) : <div className="scholarship-page-empty"><h3>No direct matches yet</h3><p>Return to the matcher and choose “I&apos;m not sure” for any answer you want help narrowing down.</p></div>}</div>
      <Link className="scholarship-page-edit" href="/">Edit my answers</Link>
    </section>
    <p className="scholarship-page-disclaimer">QScout provides a starting point, not an eligibility decision. Review each official Queen&apos;s page before applying.</p>
  </main>;
}
