export type ExistingScholarshipRow = {
  id: string;
  sourceUrl: string;
  isActive: boolean;
};

/**
 * Which existing active rows should flip to inactive after a scrape run.
 * A row is only deactivated when its own source succeeded this run and no
 * longer lists it — a row belonging to a source that failed to fetch/parse
 * is left untouched, so a transient outage never deactivates real awards.
 */
export function computeDeactivationIds(
  existingRows: ExistingScholarshipRow[],
  succeededUrls: string[],
  scrapedIds: Set<string>
): string[] {
  const succeeded = new Set(succeededUrls);
  return existingRows
    .filter((row) => row.isActive && succeeded.has(row.sourceUrl) && !scrapedIds.has(row.id))
    .map((row) => row.id);
}
