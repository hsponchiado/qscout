// Pure derivation helpers for the home page action dashboard. No fetch, no window/document,
// no React — callers (app/page.tsx) do the data loading and pass already-fetched data in.
import { resolveDeadlineDate } from "./deadline";
import type { EvaluationStatus, AnswerValue } from "./scholarships-data";
import {
  catalogueChecklist,
  catalogueQuestions,
  type CatalogueAward,
  type ChecklistItem,
  type ScholarshipContext,
} from "./catalogue-matching";

export type ActionRow = { key: string; title: string; detail: string; href: string };

// date: a hand-verified deadline (General Bursary) used as-is instead of parsing deadlineText.
export type SavedAwardInput = { key: string; title: string; deadlineText: string; date?: Date; href: string; tag?: string };
export type QuickWinInput = { key: string; title: string; unresolvedCount: number; href: string };

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NEAR_DEADLINE_DAYS = 30;
export const MAX_ROWS = 5;

export type DeadlineRow = ActionRow & { date: Date; daysLeft: number; tag?: string };

// Every saved award whose deadline text resolves to a real date, nearest first. Uncapped on
// purpose: the caller slices to MAX_ROWS and needs the full length to show an honest count
// and to know whether a "show more" link is warranted.
export function deadlineRows(saved: SavedAwardInput[], today: Date): DeadlineRow[] {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const resolved = saved
    .map((award) => ({ award, date: award.date ?? resolveDeadlineDate(award.deadlineText, today) }))
    .filter((x): x is { award: SavedAwardInput; date: Date } => x.date !== null)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return resolved.map(({ award, date }) => {
    const days = Math.round((date.getTime() - startOfToday.getTime()) / MS_PER_DAY);
    const countdown = days === 0 ? "today" : days === 1 ? "1 day" : `${days} days`;
    const detail = days < NEAR_DEADLINE_DAYS ? `${award.deadlineText} · ${countdown}` : award.deadlineText;
    return { key: award.key, title: award.title, detail, href: award.href, date, daysLeft: days, tag: award.tag };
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

export type HomeAward = {
  key: string;
  kind: "static" | "catalogue";
  id: string;
  title: string;
  section: string;
  value: string | null;
  status: EvaluationStatus;
  relevance: number;
  reasons: string[];
  evidence: string | null;
  unresolved: number;
  href: string;
  sourceUrl: string | null;
};

const STATUS_ORDER: Record<EvaluationStatus, number> = { match: 0, review: 1, "not-eligible": 2 };

// Drops not-eligible awards; match before review; within a status, most relevant first, then
// alphabetical. New array — never mutates the caller's.
export function rankHomeAwards(awards: HomeAward[]): HomeAward[] {
  return awards
    .filter((award) => award.status !== "not-eligible")
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.relevance - a.relevance || a.title.localeCompare(b.title));
}

// Deterministic "today's pick": same calendar day always picks the same candidate, the next
// day advances. Candidates are capped to the top 5 matches so the pick never surfaces a weak,
// low-relevance award just because it's the only one left in the rotation.
export function pickOfTheDay(ranked: HomeAward[], today: Date): HomeAward | null {
  const candidates = ranked.filter((award) => award.status === "match").slice(0, 5);
  if (candidates.length === 0) return null;
  const dayNumber = Math.floor(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / MS_PER_DAY);
  return candidates[dayNumber % candidates.length];
}

export function recommendedAwards(ranked: HomeAward[], excludeKey: string | null, count = 3): HomeAward[] {
  return ranked.filter((award) => award.key !== excludeKey).slice(0, count);
}

export const SIGNAL_REASONS: Record<string, string> = {
  program: "Your program fits the field described",
  year: "Your year of study fits",
  academic: "Your academic standing fits",
  need: "Financial-need criteria align with your profile",
  residency: "The citizenship or residency condition fits",
  identity: "An eligibility group you shared fits",
  impact: "You confirmed the involvement described",
  experience: "You confirmed the experience described",
};

export function matchReasons(checklist: ChecklistItem[]): string[] {
  return checklist
    .filter((item) => item.status === "met")
    .map((item) => SIGNAL_REASONS[item.signal])
    .filter((reason): reason is string => reason !== undefined);
}

export type QuestionCard = {
  awardKey: string;
  awardId: string;
  title: string;
  questionId: string;
  label: string;
  evidence: string;
  options: { value: string; label: string }[];
};

// One-answer-away queue: an award qualifies only when its checklist has exactly one unmet
// item — any more and answering one question wouldn't actually resolve it.
export function questionQueue(
  awards: CatalogueAward[],
  context: ScholarshipContext,
  answersByAward: Record<string, Record<string, AnswerValue>>
): QuestionCard[] {
  const cards: QuestionCard[] = [];
  for (const award of awards) {
    const checklist = catalogueChecklist(award, context, answersByAward[award.id] ?? {});
    const unmet = checklist.filter((item) => item.status !== "met");
    if (unmet.length !== 1) continue;
    const item = unmet[0];
    const question = catalogueQuestions(award).find((q) => q.signal === item.signal);
    if (!question) continue;
    cards.push({
      awardKey: `catalogue:${award.id}`,
      awardId: award.id,
      title: award.title,
      questionId: question.id,
      label: question.label,
      evidence: item.evidence,
      options: question.options,
    });
  }
  return cards;
}

export function answerOutcome(
  before: EvaluationStatus,
  after: EvaluationStatus,
  remaining: number
): { tone: EvaluationStatus; text: string } {
  if (after === "match" && before !== "match") return { tone: "match", text: "Now a strong match." };
  if (after === "not-eligible") return { tone: "not-eligible", text: "This one doesn’t look like a fit, so it’s off your list." };
  if (after === "match") return { tone: "match", text: "Still a strong match." };
  const text =
    remaining === 0
      ? "Still needs review — its full description needs a manual look."
      : remaining === 1
        ? "Still needs review — 1 condition left on its eligibility check."
        : `Still needs review — ${remaining} conditions left on its eligibility check.`;
  return { tone: "review", text };
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export function formatDeadlineChip(date: Date): { month: string; day: string } {
  return { month: MONTHS[date.getMonth()], day: String(date.getDate()) };
}
