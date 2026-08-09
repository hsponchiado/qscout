import { NextResponse } from "next/server";

export const revalidate = 86400;

const sourceUrl = "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards";

function clean(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&#39;/gi, "'")
    .replace(/&rsquo;|&apos;/gi, "’")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function parseAwards(html: string) {
  const headingPattern = /<h([23])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  const headings = [...html.matchAll(headingPattern)];
  const awards: { id: string; section: string; title: string; details: string }[] = [];
  let section = "Open to all students";

  headings.forEach((heading, index) => {
    const level = heading[1];
    const title = clean(heading[2]);
    if (!title) return;
    if (level === "2") {
      section = title;
      return;
    }
    if (["Related Pages", "Scholarships & Awards"].includes(title)) return;
    const start = (heading.index ?? 0) + heading[0].length;
    const end = headings[index + 1]?.index ?? html.length;
    const details = clean(html.slice(start, end));
    if (!details) return;
    const id = `${section}-${title}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    awards.push({ id, section, title, details });
  });

  const unique = new Map<string, (typeof awards)[number]>();
  for (const award of awards) {
    const key = award.title.toLowerCase().replace(/\s+/g, " ").trim();
    const existing = unique.get(key);
    if (existing) {
      existing.section = existing.section === award.section ? existing.section : `${existing.section} · ${award.section}`;
      if (award.details.length > existing.details.length) existing.details = award.details;
    } else {
      unique.set(key, award);
    }
  }
  return [...unique.values()];
}

export async function GET() {
  try {
    const response = await fetch(sourceUrl, { next: { revalidate } });
    if (!response.ok) throw new Error(`Source returned ${response.status}`);
    const html = await response.text();
    const scholarships = parseAwards(html);
    if (scholarships.length === 0) throw new Error("No scholarship headings found");
    return NextResponse.json({ sourceUrl, fetchedAt: new Date().toISOString(), scholarships });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load the scholarship catalogue." }, { status: 502 });
  }
}
