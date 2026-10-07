"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarPlus, ExternalLink, ListChecks, Star } from "lucide-react";
import Logo from "../components/Logo";
import { getSupabaseClient } from "../lib/profile";
import { loadSavedAwards, setApplicationStatus, type ApplicationStatus, type SavedAwardRef } from "../lib/saved-scholarships";
import { scholarships } from "../lib/scholarships-data";
import type { CatalogueAward } from "../lib/catalogue-matching";
import { extractDeadline } from "../lib/deadline";
import { downloadDeadlineIcs } from "../lib/ics";
import { TRACKER_STAGES, formatDeadline, groupByMonth, trackerRows, type TrackerAwardInput, type TrackerRow } from "../lib/tracker";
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
    if (userId) loadSavedAwards(userId).then(setSaved);
  }, [userId]);

  const groups = useMemo(() => {
    if (!saved) return [];
    const inputs = saved.flatMap((ref): TrackerAwardInput[] => {
      if (ref.kind === "static") {
        const s = scholarships.find((item) => item.id === ref.id);
        if (!s) return [];
        return [{ kind: "static", id: s.id, status: ref.status, title: s.title, deadlineText: extractDeadline(`${s.application} ${s.requirements.join(" ")}`), officialUrl: s.sourceUrl ?? officialScholarshipsUrl }];
      }
      const a = catalogue.find((item) => item.id === ref.id);
      if (!a) return [];
      return [{ kind: "catalogue", id: a.id, status: ref.status, title: a.title, deadlineText: extractDeadline(a.details), officialUrl: a.sourceUrl }];
    });
    return groupByMonth(trackerRows(inputs, today), today);
  }, [saved, catalogue, today]);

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
        <p className={styles.lede}>Every scholarship you’ve saved, ordered by deadline. Move each one forward as you apply. Marking it submitted also stops its reminder email.</p>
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

function TrackerRowItem({ row, onSetStatus }: { row: TrackerRow; onSetStatus: (status: ApplicationStatus) => void }) {
  const currentIndex = TRACKER_STAGES.findIndex((s) => s.stage === row.stage);
  // Picking "Result" only reveals Awarded / Not awarded; nothing is saved until one is chosen.
  const [choosingResult, setChoosingResult] = useState(false);
  const tone = row.missed ? styles.toneMissed : row.status === "awarded" ? styles.toneAwarded : row.status === "not-awarded" ? styles.toneMissed : "";

  return (
    <li className={`${styles.row} ${tone}`}>
      <div className={styles.date}>
        {row.deadline ? <><span className={styles.dateMonth}>{formatDeadline(row.deadline).split(" ")[0]}</span><span className={styles.dateDay}>{row.deadline.getDate()}</span></> : <span className={styles.dateNone}>—</span>}
      </div>

      <div className={styles.body}>
        <h3 className={styles.rowTitle}>{row.title}</h3>
        <p className={styles.stageLabel}>{stageLabel(row)}</p>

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
                  onClick={() => {
                    if (step.stage === "result") { setChoosingResult(true); return; }
                    setChoosingResult(false);
                    onSetStatus(step.status);
                  }}
                >
                  <span className={styles.dot} aria-hidden="true">{current && row.status === "awarded" ? <Star size={12} fill="currentColor" /> : null}</span>
                  <span className={styles.stepText}>{step.label}</span>
                </button>
              </div>
            );
          })}
        </div>

        {(row.stage === "result" || choosingResult) && (
          <div className={styles.result} role="group" aria-label={`Result for ${row.title}`}>
            <button type="button" className={`${styles.resultButton}${row.status === "awarded" ? ` ${styles.resultOn}` : ""}`} aria-pressed={row.status === "awarded"} onClick={() => { setChoosingResult(false); onSetStatus("awarded"); }}>Awarded</button>
            <button type="button" className={`${styles.resultButton}${row.status === "not-awarded" ? ` ${styles.resultOn}` : ""}`} aria-pressed={row.status === "not-awarded"} onClick={() => { setChoosingResult(false); onSetStatus("not-awarded"); }}>Not awarded</button>
          </div>
        )}

        <div className={styles.links}>
          <a href={row.officialUrl} target="_blank" rel="noreferrer">Official page <ExternalLink size={12} /></a>
          <Link href={eligibilityHref(row.kind, row.id)}>Eligibility check</Link>
          {row.open && row.deadline && (row.stage === "to-apply" || row.stage === "drafting") && (
            <button type="button" onClick={() => downloadDeadlineIcs({ id: row.key, title: row.title, date: row.deadline!, sourceUrl: row.officialUrl })}>
              <CalendarPlus size={12} />Add to calendar
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
