"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { formatDeadlineChip, type DeadlineRow } from "../../lib/home-actions";
import styles from "./home.module.css";

export function UpcomingDeadlines({ rows, total }: { rows: DeadlineRow[]; total: number }) {
  const closingThisWeek = rows.filter((row) => row.daysLeft <= 7).length;
  const summary = closingThisWeek > 0
    ? `${closingThisWeek} ${closingThisWeek === 1 ? "closes" : "close"} this week`
    : `${total} coming up`;

  return (
    <section className={styles.deadlinesPanel} aria-labelledby="home-deadlines-title">
      <div className={styles.sectionHead}>
        <h2 className={styles.label} id="home-deadlines-title">Upcoming deadlines</h2>
        <span className={styles.deadlinesSummary}>{summary}</span>
      </div>

      {rows.length === 0 ? (
        <p className={styles.statusLine}>No deadlines QScout could confidently read for your matches or saved awards yet.</p>
      ) : (
        <ul className={styles.deadlineList}>
          {rows.map((row) => {
            const chip = formatDeadlineChip(row.date);
            const countdown = row.daysLeft === 0 ? "Due today" : row.daysLeft === 1 ? "1 day left" : `${row.daysLeft} days left`;
            return (
              <li key={row.key}>
                <Link className={styles.deadlineRow} href={row.href}>
                  <span className={styles.deadlineChip}>
                    <span className={styles.deadlineMonth}>{chip.month}</span>
                    <span className={styles.deadlineDay}>{chip.day}</span>
                  </span>
                  <span className={styles.deadlineMid}>
                    <span className={styles.deadlineTitle}>{row.title}</span>
                    <span className={row.daysLeft <= 7 ? `${styles.deadlineCountdown} ${styles.deadlineCountdownSoon}` : styles.deadlineCountdown}>{countdown}</span>
                  </span>
                  <span className={styles.deadlineEnd}>
                    {row.tag && <span className={`${styles.label} ${styles.deadlineTag}`}>{row.tag}</span>}
                    <ArrowRight size={14} className={styles.deadlineArrow} aria-hidden="true" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className={styles.deadlinesFootnote}>Dates are read from each award’s published description. Confirm on the official page.</p>
    </section>
  );
}
