// Pure derivation behind /tracker. No fetch, no window, no React: app/tracker/page.tsx loads the
// data and passes it in. Self-checked by scripts/check-tracker.mts.
import { academicYearDeadline, isDeadlinePassed } from "./deadline";
import type { ApplicationStatus } from "./saved-scholarships";

export type TrackerStage = "to-apply" | "drafting" | "submitted" | "result";

export const TRACKER_STAGES: { stage: TrackerStage; label: string; status: ApplicationStatus }[] = [
  { stage: "to-apply", label: "To apply", status: "not-started" },
  { stage: "drafting", label: "Drafting", status: "in-progress" },
  { stage: "submitted", label: "Submitted", status: "submitted" },
  { stage: "result", label: "Result", status: "awarded" },
];

export function stageOf(status: ApplicationStatus): TrackerStage {
  if (status === "in-progress") return "drafting";
  if (status === "submitted") return "submitted";
  if (status === "awarded" || status === "not-awarded") return "result";
  return "to-apply";
}

// What the tracker needs to know about one saved award, already resolved from the static list or
// the live catalogue by the page.
export type TrackerAwardInput = {
  kind: "static" | "catalogue";
  id: string;
  status: ApplicationStatus;
  title: string;
  deadlineText: string | null;
  officialUrl: string;
};

export type TrackerRow = TrackerAwardInput & {
  key: string;
  stage: TrackerStage;
  deadline: Date | null; // this academic year's occurrence; never rolled forward
  missed: boolean;
  open: boolean; // deadline still ahead (calendar export only makes sense then)
};

export function trackerRows(awards: TrackerAwardInput[], today: Date): TrackerRow[] {
  return awards
    .map((award) => {
      const stage = stageOf(award.status);
      const deadline = academicYearDeadline(award.deadlineText, today);
      const passed = isDeadlinePassed(award.deadlineText, today);
      return {
        ...award,
        key: `${award.kind}:${award.id}`,
        stage,
        deadline,
        // Missed is derived, never stored: the deadline went by before the student submitted.
        missed: passed && (stage === "to-apply" || stage === "drafting"),
        open: deadline !== null && !passed,
      };
    })
    .sort((a, b) => (a.deadline?.getTime() ?? Infinity) - (b.deadline?.getTime() ?? Infinity) || a.title.localeCompare(b.title));
}

export type TrackerGroup = { key: string; label: string; past: boolean; rows: TrackerRow[] };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Chronological month groups for this academic year, then "No deadline found" last.
export function groupByMonth(rows: TrackerRow[], today: Date): TrackerGroup[] {
  const groups: TrackerGroup[] = [];
  const undated: TrackerRow[] = [];
  const thisMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  for (const row of rows) {
    if (!row.deadline) { undated.push(row); continue; }
    const key = `${row.deadline.getFullYear()}-${row.deadline.getMonth()}`;
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = {
        key,
        label: `${MONTHS[row.deadline.getMonth()]} ${row.deadline.getFullYear()}`,
        past: new Date(row.deadline.getFullYear(), row.deadline.getMonth(), 1) < thisMonth,
        rows: [],
      };
      groups.push(group);
    }
    group.rows.push(row);
  }
  if (undated.length) groups.push({ key: "undated", label: "No deadline found", past: false, rows: undated });
  return groups;
}

export function formatDeadline(date: Date): string {
  return `${MONTHS[date.getMonth()].slice(0, 3)} ${date.getDate()}`;
}
