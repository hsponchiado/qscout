// Pure derivation behind /tracker. No fetch, no window, no React: app/tracker/page.tsx loads the
// data and passes it in. Self-checked by scripts/check-tracker.mts.
import { academicYearDeadline, isDeadlinePassed } from "./deadline";
import type { DeadlineFacts } from "./award-facts";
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
  /** When given (award-facts), its date and Open/Closed status replace the parsed deadlineText, so every page agrees. */
  deadlineFacts?: DeadlineFacts;
  officialUrl: string;
  description: string[]; // the award's published wording, shown when the student starts applying
  materials: string[]; // ApplicationMaterial ids (catalogue-matching.ts) the published text mentions
  guide: TaskGuide; // application type + documents (howToApply), source of the checklist
  strongMatch: boolean; // already a strong match, so there is nothing left for an eligibility check to settle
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
      const deadline = award.deadlineFacts ? award.deadlineFacts.date : academicYearDeadline(award.deadlineText, today);
      const passed = award.deadlineFacts ? award.deadlineFacts.status === "Closed" : isDeadlinePassed(award.deadlineText, today);
      return {
        ...award,
        key: `${award.kind}:${award.id}`,
        stage,
        deadline,
        // Missed is derived, never stored: the deadline went by before the student submitted.
        // Automatic awards have nothing to submit, so they're never missed (same as taskProgress).
        missed: passed && (stage === "to-apply" || stage === "drafting") && award.guide.type !== "automatic",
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

const GENERAL_TIPS = [
  "Reread the award description and list every criterion it names. Answer each one directly, in the same words where you can.",
  "Use specific examples (what you did, who it helped, what changed) instead of adjectives like \"passionate\" or \"hard-working\".",
  "Aim to finish a few days before the deadline so you have time to proofread and fix uploads.",
  "Keep a copy of everything you submit; some awards ask for the same material again next year.",
];

const MATERIAL_TIPS: Record<string, string> = {
  reference: "Ask your referees two to three weeks before the deadline, and send them the award description and your resume so their letter matches the criteria.",
  statement: "Tie your statement to the award's own wording: if it mentions leadership or community, give one concrete example of each.",
  transcript: "Get your transcript early. Official copies can take several days to arrive.",
  resume: "Tailor your resume to this award and put the most relevant activities first.",
  "proof-of-enrollment": "Request your proof of enrolment early so it isn't the thing holding you up.",
  "financial-aid-profile": "Make sure your SOLUS Financial Aid & Awards Profile is complete and up to date.",
  nomination: "This award works by nomination. Ask your faculty or department how nominees are chosen and who to talk to.",
  portfolio: "Pick your strongest few pieces rather than everything you've made.",
  "separate-application": "Download the separate application form from the official page and check that every field is filled in.",
  interview: "Prepare a few short stories about your experience that line up with the criteria in the description.",
};

// Tips for the Drafting step: specific ones for the materials this award's text mentions first,
// then general advice. Never claims a requirement the published text doesn't contain.
export function draftingTips(materials: string[]): string[] {
  return [...materials.flatMap((id) => (MATERIAL_TIPS[id] ? [MATERIAL_TIPS[id]] : [])), ...GENERAL_TIPS];
}

// Per-award checklist behind the Saved tab and /tracker rows: one task per published document, then
// the submit step. Ticks are device-local; only the tracker's own controls change the stored stage.
export type TaskGuide = { type: "automatic" | "nomination" | "application" | "unknown"; documents: { label: string }[] };
export type AppTask = { id: string; label: string };
export type TaskProgress = { tasks: AppTask[]; done: number; total: number; next: AppTask | null; missed: boolean; complete: boolean; submitDone: boolean; summary: string };

export const SUBMIT_TASK_ID = "submit";

export function applicationTasks({ type, documents }: TaskGuide): AppTask[] {
  if (type === "automatic") return [{ id: "auto", label: "Nothing to submit — you\u2019re considered automatically" }];
  const docs = documents.map((d) => ({ id: `doc:${d.label}`, label: d.label }));
  if (type === "unknown") return [...docs, { id: "check", label: "Check the official page for how to apply" }];
  return [...docs, type === "nomination" ? { id: SUBMIT_TASK_ID, label: "Confirm your nomination with your faculty" } : { id: SUBMIT_TASK_ID, label: "Submit your application" }];
}

export function taskProgress(guide: TaskGuide, status: ApplicationStatus, deadlineClosed: boolean, doneIds: string[]): TaskProgress {
  const tasks = applicationTasks(guide);
  const submitted = stageOf(status) === "submitted" || stageOf(status) === "result";
  const isDone = (t: AppTask) => t.id === "auto" || doneIds.includes(t.id) || (t.id === SUBMIT_TASK_ID && submitted);
  const done = tasks.filter(isDone).length;
  const next = tasks.find((t) => !isDone(t)) ?? null;
  const missed = deadlineClosed && !submitted && guide.type !== "automatic";
  const complete = next === null;
  const summary = missed ? "Missed: the deadline has passed" : complete ? `All ${tasks.length} done` : `Next: ${next!.label} · ${done} of ${tasks.length} done`;
  return { tasks, done, total: tasks.length, next, missed, complete, submitDone: submitted || doneIds.includes(SUBMIT_TASK_ID), summary };
}
