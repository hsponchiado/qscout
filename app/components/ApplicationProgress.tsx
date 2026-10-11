"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { readJson } from "../lib/profile";
import { SUBMIT_TASK_ID, taskProgress, type TaskGuide } from "../lib/tracker";
import type { ApplicationStatus } from "../lib/saved-scholarships";

const KEY = "qscout-application-checklist"; // listed in profile.ts LOCAL_SCHOLARSHIP_DATA_KEYS

type Store = Record<string, string[]>;
const read = (): Store => { try { return readJson<Store>(window.localStorage.getItem(KEY), {}); } catch { return {}; } };

// Next task + "N of M done" line and a native <details> checklist for one saved award.
export default function ApplicationProgress({ awardKey, guide, status, deadlineClosed }: { awardKey: string; guide: TaskGuide; status: ApplicationStatus; deadlineClosed: boolean }) {
  const [doneIds, setDoneIds] = useState<string[]>([]);
  useEffect(() => { setDoneIds(read()[awardKey] ?? []); }, [awardKey]);
  const progress = taskProgress(guide, status, deadlineClosed, doneIds);

  function toggle(id: string) {
    const next = doneIds.includes(id) ? doneIds.filter((d) => d !== id) : [...doneIds, id];
    setDoneIds(next);
    try { window.localStorage.setItem(KEY, JSON.stringify({ ...read(), [awardKey]: next })); } catch { /* best effort */ }
  }

  const submitTicked = doneIds.includes(SUBMIT_TASK_ID) && (status === "not-started" || status === "in-progress");
  return (
    <details className="application-progress">
      <summary>{progress.summary}</summary>
      <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
        {progress.tasks.map((task) => {
          const forced = task.id === "auto" || (task.id === SUBMIT_TASK_ID && progress.submitDone && !doneIds.includes(task.id));
          const id = `task-${awardKey}-${task.id}`.replace(/[^a-zA-Z0-9_-]/g, "-");
          return (
            <li key={task.id}>
              <input type="checkbox" id={id} checked={forced || doneIds.includes(task.id)} disabled={forced} onChange={() => toggle(task.id)} />{" "}
              <label htmlFor={id}>{task.label}</label>
            </li>
          );
        })}
      </ul>
      {submitTicked && <p>This doesn&apos;t change your stage. <Link href="/tracker">Mark it submitted in the tracker</Link>.</p>}
    </details>
  );
}
