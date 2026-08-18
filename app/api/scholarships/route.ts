import { NextResponse } from "next/server";
import { sources, scrapeAllSources } from "../../lib/scholarship-scraper";

export const revalidate = 86400;

export async function GET() {
  const { succeeded, failedUrls } = await scrapeAllSources();
  for (const url of failedUrls) console.error(`[scholarships] source failed: ${url}`);

  if (succeeded.length === 0) {
    return NextResponse.json({ error: "Unable to load the scholarship catalogue." }, { status: 502 });
  }

  return NextResponse.json({ sourceUrl: sources[0].url, fetchedAt: new Date().toISOString(), scholarships: succeeded });
}
