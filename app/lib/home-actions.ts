// Pure derivation helpers for the home page action dashboard. No fetch, no window/document,
// no React — callers (app/page.tsx) do the data loading and pass already-fetched data in.
import { resolveDeadlineDate } from "./deadline";
import type { ChecklistItem } from "./catalogue-matching";

export type ActionRow = { key: string; title: string; detail: string; href: string };
export type ProfileGap = { field: string; label: string; blocked: number };

export type SavedAwardInput = { key: string; title: string; deadlineText: string; href: string };
export type QuickWinInput = { key: string; title: string; unresolvedCount: number; href: string };
export type ProfileFieldsInput = {
  program?: string;
  year?: string;
  academicStanding?: string;
  financialNeed?: string;
  residency?: string;
  eligibilityGroups?: string[];
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NEAR_DEADLINE_DAYS = 30;
const MAX_ROWS = 5;

// Only awards whose deadline text resolves to a real date appear, nearest first, capped at 5.
export function deadlineRows(saved: SavedAwardInput[], today: Date): ActionRow[] {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const resolved = saved
    .map((award) => ({ award, date: resolveDeadlineDate(award.deadlineText, today) }))
    .filter((x): x is { award: SavedAwardInput; date: Date } => x.date !== null)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return resolved.slice(0, MAX_ROWS).map(({ award, date }) => {
    const days = Math.round((date.getTime() - startOfToday.getTime()) / MS_PER_DAY);
    const detail = days < NEAR_DEADLINE_DAYS ? `${award.deadlineText} · ${days} days` : award.deadlineText;
    return { key: award.key, title: award.title, detail, href: award.href };
  });
}

// Maps already-computed quick wins (from findQuickWins + a checklist unresolved-count) to rows.
export function quickWinRows(wins: QuickWinInput[]): ActionRow[] {
  return wins.slice(0, MAX_ROWS).map((win) => ({
    key: win.key,
    title: win.title,
    detail: win.unresolvedCount === 1 ? "1 condition left" : `${win.unresolvedCount} conditions left`,
    href: win.href,
  }));
}

function hrefForKey(key: string): string {
  const separatorIndex = key.indexOf(":");
  const kind = separatorIndex === -1 ? key : key.slice(0, separatorIndex);
  const id = separatorIndex === -1 ? key : key.slice(separatorIndex + 1);
  return `/scholarships?highlight=${encodeURIComponent(id)}&highlightKind=${encodeURIComponent(kind)}`;
}

// seenKeys undefined/empty means the seen_match_ids migration hasn't run (or this is the first
// load ever) — silently seed, render nothing. This is the migration's safety behaviour.
export function newMatchRows(
  currentKeys: string[],
  seenKeys: string[] | undefined,
  titles: Record<string, string>
): { rows: ActionRow[]; seedOnly: boolean } {
  if (!seenKeys || seenKeys.length === 0) return { rows: [], seedOnly: true };
  const seen = new Set(seenKeys);
  const rows: ActionRow[] = [];
  for (const key of currentKeys) {
    if (seen.has(key)) continue;
    const title = titles[key];
    if (!title) continue;
    rows.push({ key, title, detail: "now a strong match", href: hrefForKey(key) });
    if (rows.length === MAX_ROWS) break;
  }
  return { rows, seedOnly: false };
}

const SIGNAL_FIELDS: Record<string, { field: keyof ProfileFieldsInput; label: string }> = {
  program: { field: "program", label: "Program" },
  year: { field: "year", label: "Year" },
  academic: { field: "academicStanding", label: "Academic standing" },
  need: { field: "financialNeed", label: "Financial need" },
  residency: { field: "residency", label: "Residency" },
  identity: { field: "eligibilityGroups", label: "Eligibility groups" },
};

// A defined array (even empty) counts as answered — lets a student who legitimately belongs
// to no eligibility group reach 100%, matching profileCompleteness's rule for the same field.
function isAnswered(value: string | string[] | undefined): boolean {
  if (Array.isArray(value)) return true;
  return value !== undefined && value !== "";
}

// impact/experience are never keys in SIGNAL_FIELDS, so they can never produce a gap here —
// no profile field could resolve them anyway.
export function profileGaps(checklists: ChecklistItem[][], profile: ProfileFieldsInput): ProfileGap[] {
  const counts = new Map<string, number>();
  for (const checklist of checklists) {
    for (const item of checklist) {
      if (item.status !== "unknown") continue;
      if (!(item.signal in SIGNAL_FIELDS)) continue;
      counts.set(item.signal, (counts.get(item.signal) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([signal]) => !isAnswered(profile[SIGNAL_FIELDS[signal].field]))
    .map(([signal, blocked]) => ({ field: signal, label: SIGNAL_FIELDS[signal].label, blocked }))
    .sort((a, b) => b.blocked - a.blocked)
    .slice(0, 3);
}

const COMPLETENESS_FIELDS: (keyof ProfileFieldsInput)[] = [
  "program",
  "year",
  "academicStanding",
  "financialNeed",
  "residency",
  "eligibilityGroups",
];

export function profileCompleteness(profile: ProfileFieldsInput): number {
  const answered = COMPLETENESS_FIELDS.filter((field) => isAnswered(profile[field])).length;
  return Math.round((answered / COMPLETENESS_FIELDS.length) * 100);
}

// Counts non-empty blocks, not rows inside them.
export function subheadCount(blockRowCounts: number[]): number {
  return blockRowCounts.filter((count) => count > 0).length;
}
