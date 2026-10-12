"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CalendarPlus, ExternalLink, ListChecks, Star, X } from "lucide-react";
import Logo from "../components/Logo";
import { getSupabaseClient, loadProfile, readJson, type StudentProfile } from "../lib/profile";
import { loadSavedAwards, setApplicationStatus, type ApplicationStatus, type SavedAwardRef } from "../lib/saved-scholarships";
import { deriveStaticAnswers, scholarships, type AnswerValue } from "../lib/scholarships-data";
import { catalogueApplicationChecklist, catalogueEvaluation, emptyContext, type CatalogueAward } from "../lib/catalogue-matching";
import { extractDeadline } from "../lib/deadline";
import { awardFacts } from "../lib/award-facts";
import ApplicationProgress from "../components/ApplicationProgress";
import { howToApply } from "../lib/application-guide";
import { downloadDeadlineIcs } from "../lib/ics";
import { TRACKER_STAGES, draftingTips, formatDeadline, groupByMonth, trackerRows, type TrackerAwardInput, type TrackerRow, type TrackerStage } from "../lib/tracker";
import styles from "./tracker.module.css";

const officialScholarshipsUrl = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";

function eligibilityHref(kind: "static" | "catalogue", id: string) {
  return `/eligibility?kind=${kind}&id=${encodeURIComponent(id)}`;
}

function stageLabel(row: TrackerRow) {
  if (row.missed && row.deadline) return `Missed · deadline was ${formatDeadline(row.deadline)}`;
  if (row.status === "awarded") return "Awarded";
  if (row.status === "not-awarded") return "Not awarded";
  return TRACKER_STAGES.find((s) => s.stage === row.stage)!.label;
}

export default function TrackerPage() {
  const [today] = useState(() => new Date());
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [saved, setSaved] = useState<SavedAwardRef[] | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueAward[]>([]);
  const [catalogueStatus, setCatalogueStatus] = useState<"loading" | "ready" | "offline">("loading");
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null | undefined>(undefined);
  const [staticAnswers, setStaticAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});
  const [catalogueAnswers, setCatalogueAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) { setUserId(null); return; }
    supabase.auth.getUser().then(({ data }) => setUserId(data.user?.id ?? null));
    fetch("/api/scholarships")
      .then((response) => { if (!response.ok) throw new Error("Catalogue unavailable"); return response.json() as Promise<{ scholarships: CatalogueAward[] }>; })
      .then((data) => { setCatalogue(data.scholarships); setCatalogueStatus("ready"); })
      .catch(() => setCatalogueStatus("offline"));
  }, []);

  useEffect(() => {
    if (!userId) return;
    loadSavedAwards(userId).then(setSaved);
    loadProfile(userId).then(setProfile);
    // Same device-local answer stores /scholarships and the home page read.
    setStaticAnswers(readJson<Record<string, Record<string, AnswerValue>>>(window.localStorage.getItem("qscout-scholarship-specific-answers"), {}));
    setCatalogueAnswers(readJson<Record<string, Record<string, AnswerValue>>>(window.localStorage.getItem("qscout-scholarship-catalogue-answers"), {}));
  }, [userId]);

  // Same profile-to-context shape as app/page.tsx, so match status agrees with the rest of QScout.
  const context = useMemo(() => profile
    ? { ...emptyContext, ...profile, hasProfile: true, interests: profile.interests ?? emptyContext.interests, skills: profile.skills ?? emptyContext.skills, opportunityTypes: profile.opportunityTypes ?? emptyContext.opportunityTypes }
    : emptyContext, [profile]);

  const groups = useMemo(() => {
    if (!saved) return [];
    // Until the profile loads, treat everything as a match so the eligibility link doesn't flash in and out.
    const profileReady = profile !== undefined;
    const defaults = deriveStaticAnswers(context);
    const inputs = saved.flatMap((ref): TrackerAwardInput[] => {
      if (ref.kind === "static") {
        const s = scholarships.find((item) => item.id === ref.id);
        if (!s) return [];
        return [{ kind: "static", id: s.id, status: ref.status, title: s.title, deadlineText: extractDeadline(`${s.application} ${s.requirements.join(" ")}`), deadlineFacts: awardFacts(s, today).deadline, officialUrl: s.sourceUrl ?? officialScholarshipsUrl, description: [s.summary, `How to apply: ${s.application}`, ...s.requirements], materials: [], guide: howToApply(s), strongMatch: !profileReady || s.evaluate({ ...defaults[s.id], ...staticAnswers[s.id] }).status === "match" }];
      }
      const a = catalogue.find((item) => item.id === ref.id);
      if (!a) return [];
      return [{ kind: "catalogue", id: a.id, status: ref.status, title: a.title, deadlineText: extractDeadline(a.details), deadlineFacts: awardFacts(a, today).deadline, officialUrl: a.sourceUrl, description: [a.details], materials: catalogueApplicationChecklist(a).map((item) => item.id), guide: howToApply(a), strongMatch: !profileReady || catalogueEvaluation(a, context, catalogueAnswers[a.id] ?? {}).status === "match" }];
    });
    return groupByMonth(trackerRows(inputs, today), today);
  }, [saved, catalogue, today, profile, context, staticAnswers, catalogueAnswers]);

  async function setStatus(row: TrackerRow, status: ApplicationStatus) {
    if (!userId || !saved || status === row.status) return;
    const previous = saved;
    setError(null);
    setSaved(saved.map((ref) => (ref.kind === row.kind && ref.id === row.id ? { ...ref, status } : ref)));
    try {
      await setApplicationStatus(userId, row.kind, row.id, status);
    } catch {
      setSaved(previous);
      setError(`Couldn’t update “${row.title}” right now. Try again.`);
    }
  }

  const grainient = <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>;
  const header = (
    <div className={styles.topBar}>
      <Link className={styles.backLink} href="/"><ArrowLeft size={16} />Back to QScout</Link>
      <Link className={styles.mark} href="/" aria-label="QScout home"><Logo /></Link>
    </div>
  );

  if (userId === undefined || (userId && saved === null)) {
    return <main className={styles.page}>{grainient}{header}<p className={styles.notice}>Loading your applications…</p></main>;
  }

  const waitingOnCatalogue = catalogueStatus === "loading" && saved?.some((ref) => ref.kind === "catalogue");

  return (
    <main className={styles.page}>
      {grainient}
      {header}
      <header className={styles.masthead}>
        <h1 className={styles.title}>Application tracker</h1>
        <p className={styles.lede}>Every scholarship you’ve saved, ordered by deadline. Move each one forward as you apply. Marking it submitted also cancels any pending reminder email.</p>
      </header>

      {!userId && (
        <section className={styles.empty}>
          <p>Sign in to track your scholarship applications.</p>
          <Link className={styles.primary} href="/">Sign in</Link>
        </section>
      )}

      {userId && saved?.length === 0 && (
        <section className={styles.empty}>
          <ListChecks size={28} aria-hidden="true" />
          <p>Nothing to track yet. Save scholarships with the bookmark icon and they’ll show up here.</p>
          <Link className={styles.primary} href="/scholarships">Find scholarships</Link>
        </section>
      )}

      {catalogueStatus === "offline" && saved?.some((ref) => ref.kind === "catalogue") && (
        <p className={styles.notice}>QScout couldn’t reach the Queen’s catalogue just now, so some saved awards aren’t shown. Reload to try again.</p>
      )}
      {waitingOnCatalogue && <p className={styles.notice}>Loading the Queen’s catalogue…</p>}
      {error && <p className={`${styles.notice} ${styles.noticeError}`} role="alert">{error}</p>}

      {groups.map((group) => (
        <section key={group.key} className={`${styles.group}${group.past ? ` ${styles.groupPast}` : ""}`} aria-labelledby={`month-${group.key}`}>
          <h2 className={styles.month} id={`month-${group.key}`}>{group.label}</h2>
          <ol className={styles.rows}>
            {group.rows.map((row) => <TrackerRowItem key={row.key} row={row} onSetStatus={(status) => setStatus(row, status)} />)}
          </ol>
        </section>
      ))}
    </main>
  );
}

type Panel = "award" | "tips" | "luck" | null;

// Which info box each stage opens when the student moves into it.
const PANEL_FOR: Record<Exclude<TrackerStage, "result">, Panel> = { "to-apply": "award", drafting: "tips", submitted: "luck" };

const CONFETTI_COLORS = ["#EEBD31", "#9D1939", "#11335D", "#ffffff", "#4ade80"];

// A one-shot burst of CSS-animated pieces from the Result dot. Pieces get random directions once,
// on mount; remounting (new key) fires another burst.
function Confetti() {
  const [pieces] = useState(() => Array.from({ length: 36 }, (_, i) => {
    const angle = Math.random() * Math.PI * 2;
    const distance = 50 + Math.random() * 90;
    return {
      dx: `${Math.cos(angle) * distance}px`,
      dy: `${Math.sin(angle) * distance - 30}px`,
      rot: `${Math.random() * 720 - 360}deg`,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      delay: `${Math.random() * 80}ms`,
    };
  }));
  return (
    <span className={styles.confetti} aria-hidden="true">
      {pieces.map((p, i) => <i key={i} style={{ "--dx": p.dx, "--dy": p.dy, "--rot": p.rot, background: p.color, animationDelay: p.delay } as React.CSSProperties} />)}
    </span>
  );
}

function TrackerRowItem({ row, onSetStatus }: { row: TrackerRow; onSetStatus: (status: ApplicationStatus) => void }) {
  const [panel, setPanel] = useState<Panel>(null);
  // Picking "Result" only reveals Awarded / Not awarded; nothing is saved until one is chosen.
  const [choosingResult, setChoosingResult] = useState(false);
  const [bursts, setBursts] = useState(0);
  const currentIndex = TRACKER_STAGES.findIndex((s) => s.stage === row.stage);
  const tone = row.missed ? styles.toneMissed : row.status === "awarded" ? styles.toneAwarded : row.status === "not-awarded" ? styles.toneMissed : "";

  function goTo(stage: TrackerStage) {
    if (stage === "result") { setChoosingResult(true); setPanel(null); return; }
    setChoosingResult(false);
    onSetStatus(TRACKER_STAGES.find((s) => s.stage === stage)!.status);
    setPanel(PANEL_FOR[stage]);
  }

  function chooseResult(status: "awarded" | "not-awarded") {
    setChoosingResult(false);
    onSetStatus(status);
    if (status === "awarded" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) setBursts((n) => n + 1);
  }

  // The bottom-right button always offers the next step, so the dots are optional.
  const action =
    row.stage === "to-apply" ? { label: "Apply", run: () => setPanel(panel === "award" ? null : "award") }
    : row.stage === "drafting" ? { label: "Mark as submitted", run: () => goTo("submitted") }
    : row.stage === "submitted" ? { label: "Add result", run: () => goTo("result") }
    : null;

  return (
    <li className={`${styles.row} ${tone}`}>
      <div className={styles.date}>
        {row.deadline ? <><span className={styles.dateMonth}>{formatDeadline(row.deadline).split(" ")[0]}</span><span className={styles.dateDay}>{row.deadline.getDate()}</span></> : <span className={styles.dateNone}>—</span>}
      </div>

      <div className={styles.body}>
        <h3 className={styles.rowTitle}>{row.title}</h3>
        <p className={styles.stageLabel}>{stageLabel(row)}</p>
        <ApplicationProgress awardKey={row.key} guide={row.guide} status={row.status} deadlineClosed={row.deadlineFacts ? row.deadlineFacts.status === "Closed" : row.deadline !== null && !row.open} />

        <div className={styles.stepper} role="group" aria-label={`Application stage for ${row.title}`}>
          {TRACKER_STAGES.map((step, index) => {
            const done = index < currentIndex;
            const current = index === currentIndex;
            return (
              <div key={step.stage} className={styles.stepWrap}>
                {index > 0 && <span className={`${styles.connector}${index <= currentIndex ? ` ${styles.connectorDone}` : ""}`} aria-hidden="true" />}
                <button
                  type="button"
                  className={`${styles.step}${done ? ` ${styles.stepDone}` : ""}${current ? ` ${styles.stepCurrent}` : ""}`}
                  aria-pressed={current}
                  aria-label={`Mark ${row.title} as ${step.label}`}
                  onClick={() => goTo(step.stage)}
                >
                  <span className={styles.dot} aria-hidden="true">{current && row.status === "awarded" ? <Star size={12} fill="currentColor" /> : null}</span>
                  <span className={styles.stepText}>{step.label}</span>
                </button>
                {step.stage === "result" && bursts > 0 && <Confetti key={bursts} />}
              </div>
            );
          })}
        </div>

        {(row.stage === "result" || choosingResult) && (
          <div className={styles.result} role="group" aria-label={`Result for ${row.title}`}>
            <button type="button" className={`${styles.resultButton}${row.status === "awarded" ? ` ${styles.resultOn}` : ""}`} aria-pressed={row.status === "awarded"} onClick={() => chooseResult("awarded")}>Awarded</button>
            <button type="button" className={`${styles.resultButton}${row.status === "not-awarded" ? ` ${styles.resultOn}` : ""}`} aria-pressed={row.status === "not-awarded"} onClick={() => chooseResult("not-awarded")}>Not awarded</button>
          </div>
        )}

        {panel && (
          <div className={styles.panel} role="region" aria-label={panel === "award" ? "Award details" : panel === "tips" ? "Drafting tips" : "Good luck"}>
            <button type="button" className={styles.panelClose} aria-label="Close" onClick={() => setPanel(null)}><X size={14} /></button>
            {panel === "award" && <>
              <p className={styles.panelEyebrow}>From the official Queen&apos;s description</p>
              {row.description.map((text, i) => <p key={i} className={styles.panelText}>{text}</p>)}
              <div className={styles.panelActions}>
                <a href={row.officialUrl} target="_blank" rel="noreferrer">Open the official page <ExternalLink size={12} /></a>
                {row.stage === "to-apply" && <button type="button" className={styles.panelPrimary} onClick={() => goTo("drafting")}>Start drafting <ArrowRight size={14} /></button>}
              </div>
            </>}
            {panel === "tips" && <>
              <p className={styles.panelEyebrow}>Drafting tips</p>
              <ul className={styles.tips}>{draftingTips(row.materials).map((tip) => <li key={tip}>{tip}</li>)}</ul>
            </>}
            {panel === "luck" && <>
              <p className={styles.panelEyebrow}>Submitted</p>
              <p className={styles.panelHeadline}>Nice work, and good luck! 🍀</p>
              <p className={styles.panelText}>QScout won&apos;t send a deadline reminder for this one. Queen&apos;s says students are notified by Financial Aid and Awards or their faculty if they&apos;re selected, so keep an eye on your Queen&apos;s email. When you hear back, come here and add the result.</p>
            </>}
          </div>
        )}

        <div className={styles.links}>
          <a href={row.officialUrl} target="_blank" rel="noreferrer">Official page <ExternalLink size={12} /></a>
          {!row.strongMatch && <Link href={eligibilityHref(row.kind, row.id)}>Eligibility check</Link>}
          {row.open && row.deadline && (row.stage === "to-apply" || row.stage === "drafting") && (
            <button type="button" onClick={() => downloadDeadlineIcs({ id: row.key, title: row.title, date: row.deadline!, sourceUrl: row.officialUrl, verified: row.deadlineFacts?.verified })}>
              <CalendarPlus size={12} />Add to calendar
            </button>
          )}
          {action && <button type="button" className={styles.nextAction} onClick={action.run}>{action.label} <ArrowRight size={14} /></button>}
        </div>
      </div>
    </li>
  );
}
