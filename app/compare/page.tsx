"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Logo from "../components/Logo";
import { getSupabaseClient, loadProfile, readJson } from "../lib/profile";
import { scholarships, type AnswerValue } from "../lib/scholarships-data";
import { emptyContext, type CatalogueAward, type ScholarshipContext } from "../lib/catalogue-matching";
import { buildCompareColumn, parseCompareItems, type CompareColumn } from "../lib/compare";
import styles from "./compare.module.css";

const ROWS: { label: string; cell: (c: CompareColumn) => React.ReactNode }[] = [
  { label: "Who it’s for", cell: (c) => <>
    <ul>{c.requirements.length ? c.requirements.map((r) => <li key={r}>{r}</li>) : <li className={styles.unknown}>No requirements published. Check the official page.</li>}</ul>
    {c.statuses.length > 0 && <ul className={styles.statuses} aria-label="Your status against these requirements">{c.statuses.map((s) => <li key={s.label}><b>{s.status}:</b> {s.label}</li>)}</ul>}
  </> },
  { label: "Amount", cell: (c) => <span className={c.amount === "Amount not published" ? styles.unknown : undefined}>{c.amount}</span> },
  { label: "Deadline", cell: (c) => <><b>{c.deadline.status}</b> · {c.deadline.label}{c.deadline.note && <small>{c.deadline.note}</small>}<small>{c.deadline.provenance}</small></> },
  { label: "How to apply", cell: (c) => <>{c.apply.type}<br /><a href={c.apply.url} target="_blank" rel="noreferrer">{c.apply.linkLabel} <ExternalLink size={12} aria-hidden="true" /></a></> },
  { label: "Documents", cell: (c) => c.documents.length ? <ul>{c.documents.map((d) => <li key={d}>{d}</li>)}</ul> : <span className={styles.unknown}>None listed</span> },
];

export default function ComparePage() {
  const [param, setParam] = useState<string | null | undefined>(undefined);
  const [catalogue, setCatalogue] = useState<CatalogueAward[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [context, setContext] = useState<ScholarshipContext>(emptyContext);
  const [answers, setAnswers] = useState<Record<string, Record<string, AnswerValue>>>({});

  useEffect(() => {
    setParam(new URLSearchParams(window.location.search).get("items"));
    setAnswers(readJson<Record<string, Record<string, AnswerValue>>>(window.localStorage.getItem("qscout-scholarship-catalogue-answers"), {}));
    fetch("/api/scholarships").then((r) => { if (!r.ok) throw new Error(); return r.json() as Promise<{ scholarships: CatalogueAward[] }>; }).then((d) => setCatalogue(d.scholarships)).catch(() => { setCatalogue([]); setOffline(true); });
    const supabase = getSupabaseClient();
    supabase?.auth.getUser().then(({ data }) => {
      if (data.user) loadProfile(data.user.id).then((p) => { if (p) setContext((c) => ({ ...c, ...p, hasProfile: true, interests: p.interests ?? c.interests, skills: p.skills ?? c.skills, opportunityTypes: p.opportunityTypes ?? c.opportunityTypes })); });
    });
  }, []);

  const { columns, skipped } = useMemo(() => {
    if (param === undefined || catalogue === null) return { columns: null, skipped: [] as string[] };
    const { items, skipped } = parseCompareItems(param, scholarships, catalogue);
    const today = new Date();
    const columns = items.map(({ kind, id }) => buildCompareColumn(kind, kind === "static" ? scholarships.find((s) => s.id === id)! : catalogue.find((a) => a.id === id)!, today, { context, answers: answers[id] ?? {} }));
    return { columns, skipped };
  }, [param, catalogue, context, answers]);

  return <main className={styles.page}>
    <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>
    <div className={styles.topBar}>
      <Link className={styles.back} href="/scholarships"><ArrowLeft size={16} />Back to scholarships</Link>
      <Link href="/" aria-label="QScout home"><Logo /></Link>
    </div>
    <h1 className={styles.title}>Compare awards</h1>
    {skipped.length > 0 && <p className={styles.note} role="status">{skipped.length} {skipped.length === 1 ? "item" : "items"} in the link couldn’t be shown (unknown award or more than 3).</p>}
    {offline && <p className={styles.note} role="status">The live catalogue is unavailable, so catalogue awards can’t be shown right now.</p>}
    {columns === null ? <p className={styles.note}>Loading…</p> : columns.length < 2 ? <p className={styles.note}>Pick at least two awards on <Link href="/scholarships">the scholarships page</Link> to compare them.</p> : <>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className={styles.srOnly}>Side-by-side comparison of {columns.length} awards</caption>
          <thead><tr><td />{columns.map((c) => <th key={c.key} scope="col">{c.title}</th>)}</tr></thead>
          <tbody>{ROWS.map((row) => <tr key={row.label}><th scope="row">{row.label}</th>{columns.map((c) => <td key={c.key}>{row.cell(c)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <div className={styles.stack}>{columns.map((c) => <article key={c.key} className={styles.card}>
        <h2>{c.title}</h2>
        {ROWS.map((row) => <section key={row.label}><h3>{row.label}</h3><div>{row.cell(c)}</div></section>)}
      </article>)}</div>
      <p className={styles.note}>Values come from each award’s published text. The official page always governs the final decision.</p>
    </>}
  </main>;
}
