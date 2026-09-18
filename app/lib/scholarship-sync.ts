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
  const succeeded = new Set(succeededUrls.map(withoutFragment));
  return existingRows
    .filter((row) => row.isActive && succeeded.has(withoutFragment(row.sourceUrl)) && !scrapedIds.has(row.id))
    .map((row) => row.id);
}

/**
 * A stored `source_url` is a deep link to the award's own anchor on its source page
 * (`…/scholarships-awards#minkler-f-w`), while `succeededUrls` holds the plain page URLs the
 * scraper fetched. Both sides are compared without their fragment so a row still matches the
 * source it came from -- without this, every row would look like it belonged to a source that did
 * not run this time and nothing would ever be deactivated.
 */
function withoutFragment(url: string) {
  const hash = url.indexOf("#");
  return hash === -1 ? url : url.slice(0, hash);
}
