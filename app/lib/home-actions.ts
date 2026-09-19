// Pure derivation helpers for the home page action dashboard. No fetch, no window/document,
// no React — callers (app/page.tsx) do the data loading and pass already-fetched data in.
import { resolveDeadlineDate } from "./deadline";

export type ActionRow = { key: string; title: string; detail: string; href: string };

export type SavedAwardInput = { key: string; title: string; deadlineText: string; href: string };
export type QuickWinInput = { key: string; title: string; unresolvedCount: number; href: string };

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NEAR_DEADLINE_DAYS = 30;
export const MAX_ROWS = 5;

// Every saved award whose deadline text resolves to a real date, nearest first. Uncapped on
// purpose: the caller slices to MAX_ROWS and needs the full length to show an honest count
// and to know whether a "show more" link is warranted.
export function deadlineRows(saved: SavedAwardInput[], today: Date): ActionRow[] {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const resolved = saved
    .map((award) => ({ award, date: resolveDeadlineDate(award.deadlineText, today) }))
    .filter((x): x is { award: SavedAwardInput; date: Date } => x.date !== null)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return resolved.map(({ award, date }) => {
    const days = Math.round((date.getTime() - startOfToday.getTime()) / MS_PER_DAY);
    const countdown = days === 0 ? "today" : days === 1 ? "1 day" : `${days} days`;
    const detail = days < NEAR_DEADLINE_DAYS ? `${award.deadlineText} · ${countdown}` : award.deadlineText;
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

// Counts non-empty blocks, not rows inside them.
export function subheadCount(blockRowCounts: number[]): number {
  return blockRowCounts.filter((count) => count > 0).length;
}
