import type { CatalogueAward } from "./catalogue-matching";
import { extractDeadline, resolveDeadlineDate } from "./deadline";
import type { ApplicationStatus } from "./saved-scholarships";

export type SavedReminderRow = { userId: string; awardId: string; applicationStatus: ApplicationStatus };
export type QualifyingReminder = { userId: string; award: CatalogueAward; deadlineText: string; daysUntil: number; applicationStatus: ApplicationStatus };

const DONE_STATUSES: ApplicationStatus[] = ["submitted", "awarded", "not-awarded"];

export function findQualifyingReminders(
  rows: SavedReminderRow[],
  catalogue: Map<string, CatalogueAward>,
  today: Date = new Date()
): QualifyingReminder[] {
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const results: QualifyingReminder[] = [];
  for (const row of rows) {
    if (DONE_STATUSES.includes(row.applicationStatus)) continue;
    const award = catalogue.get(row.awardId);
    if (!award) continue;
    const deadlineText = extractDeadline(award.details);
    if (!deadlineText) continue;
    const deadlineDate = resolveDeadlineDate(deadlineText, today);
    if (!deadlineDate) continue;
    const daysUntil = Math.ceil((deadlineDate.getTime() - startOfToday.getTime()) / 86400000);
    if (daysUntil >= 0 && daysUntil <= 7) {
      results.push({ userId: row.userId, award, deadlineText, daysUntil, applicationStatus: row.applicationStatus });
    }
  }
  return results;
}
