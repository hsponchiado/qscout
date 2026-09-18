type Source = {
  url: string;
  sectionAllowlist?: string[];
  flatSectionTitle?: string;
  sourceLabel: string;
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};

export const sources: Source[] = [
  {
    url: "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards",
    sourceLabel: "Current students · Scholarships & Awards catalogue",
    applicationRequired: true,
  },
  {
    url: "https://www.queensu.ca/registrar/financial-aid/no-application-required/future-students/automatic-awards",
    // Allowlist the accordion category, not the <h2> above it: parseAwards treats an accordion
    // heading as a section boundary too, so an award under "Named Awards" > "Automatic Named
    // Admission Awards" is tagged with the inner name. Allowlisting the <h2> matched nothing and
    // this whole source failed with "No scholarship headings found".
    sectionAllowlist: ["Automatic Named Admission Awards"],
    sourceLabel: "Entering students · Automatic admission awards",
    applicationRequired: false,
    audience: "entering-undergrad",
  },
  {
    url: "https://www.queensu.ca/registrar/financial-aid/no-application-required/current-students",
    // Same reason as above: the awards under the "Open to All Current Students" <h2> are tagged
    // with the accordion category "Automatic Awards". "Faculty Specific" is its own <h2> section
    // on the same page and is included deliberately.
    sectionAllowlist: ["Automatic Awards", "Faculty Specific"],
    sourceLabel: "Current students · No-application awards",
    applicationRequired: false,
  },
  {
    url: "https://www.queensu.ca/registrar/financial-aid/application-required/future-students/admission-bursaries/any-faculty-school",
    sectionAllowlist: ["Named Undergraduate Admission Bursaries"],
    flatSectionTitle: "Named Undergraduate Admission Bursaries",
    sourceLabel: "Entering students · Admission bursaries",
    applicationRequired: true,
    audience: "entering-undergrad",
  },
];

// Cache hint for the outbound fetch to each Queen's source page — unrelated to
// Next.js's route-segment `revalidate` export (that stays in route.ts).
const SOURCE_CACHE_SECONDS = 86400;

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

function parseAwards(html: string, flatSectionTitle?: string) {
  const headingPattern = /<h([23])\b([^>]*)>([\s\S]*?)<\/h\1>/gi;
  const headings = [...html.matchAll(headingPattern)];
  const awards: { id: string; section: string; title: string; details: string; anchor?: string }[] = [];
  let section = "Open to all students";

  headings.forEach((heading, index) => {
    const level = heading[1];
    const attributes = heading[2];
    const title = clean(heading[3]);
    if (!title) return;
    // The live page wraps each real category (e.g. "Engineering and Applied Science
    // Students") in an accordion card whose heading is an <h3 class="mb-0">, not an
    // <h2> — individual award headings are plain <h3> with no class. Without this
    // check, only <h2> counted as a section boundary, so every accordion category
    // heading fell through as a regular (bogus) award and every real award inherited
    // whatever <h2> happened to appear earliest on the page.
    const isAccordionCategory = level === "3" && /\bclass="[^"]*\bmb-0\b[^"]*"/.test(attributes);
    const isSectionHeading = flatSectionTitle ? title === flatSectionTitle : (level === "2" || isAccordionCategory);
    if (isSectionHeading) {
      section = title;
      return;
    }
    if (["Related Pages", "Scholarships & Awards", "Thank Your Donor", "Automatic Awards"].includes(title)) return;
    const start = (heading.index ?? 0) + heading[0].length;
    const end = headings[index + 1]?.index ?? html.length;
    const details = clean(html.slice(start, end));
    if (!details) return;
    const id = `${section}-${title}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    // Queen's marks each award with an empty anchor inside its heading --
    // `<h3><a id="minkler-f-w" name="minkler-f-w"></a>F. W. Minkler Award</h3>` -- and the page's
    // own script expands the surrounding accordion when that fragment is in the URL. Capturing it
    // turns "View official page" into a link to the award itself instead of the top of a 6,000px
    // list. Awards whose heading carries no anchor simply keep the plain page URL.
    const anchor = /<a\b[^>]*\bid="([^"]+)"/i.exec(heading[3])?.[1];
    awards.push({ id, section, title, details, anchor });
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

export type TaggedAward = ReturnType<typeof parseAwards>[number] & {
  sourceUrl: string;
  sourceLabel: string;
  applicationRequired: boolean;
  audience?: "entering-undergrad";
};

async function fetchSource(source: Source): Promise<TaggedAward[]> {
  const response = await fetch(source.url, {
    signal: AbortSignal.timeout(15000),
    next: { revalidate: SOURCE_CACHE_SECONDS },
  });
  if (!response.ok) throw new Error(`Source returned ${response.status}: ${source.url}`);
  const html = await response.text();
  const awards = parseAwards(html, source.flatSectionTitle);
  const filtered = source.sectionAllowlist
    ? awards.filter((award) => source.sectionAllowlist!.includes(award.section))
    : awards;
  if (filtered.length === 0) throw new Error(`No scholarship headings found for ${source.url}`);
  return filtered.map((award) => ({
    ...award,
    sourceUrl: award.anchor ? `${source.url}#${award.anchor}` : source.url,
    sourceLabel: source.sourceLabel,
    applicationRequired: source.applicationRequired,
    audience: source.audience,
  }));
}

export function mergeAwards(groups: TaggedAward[][]) {
  const unique = new Map<string, TaggedAward>();
  for (const award of groups.flat()) {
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

/**
 * Scrapes all 4 sources. Never throws: a failing source is reported in
 * `failedUrls` instead, so callers can distinguish "this source has nothing
 * new" from "this source is down right now."
 */
export async function scrapeAllSources(): Promise<{
  succeeded: TaggedAward[];
  succeededUrls: string[];
  failedUrls: string[];
}> {
  const results = await Promise.allSettled(sources.map((source) => fetchSource(source)));
  const succeededUrls: string[] = [];
  const failedUrls: string[] = [];
  const groups: TaggedAward[][] = [];

  results.forEach((result, index) => {
    const source = sources[index];
    if (result.status === "fulfilled") {
      succeededUrls.push(source.url);
      groups.push(result.value);
    } else {
      failedUrls.push(source.url);
      console.error(`[scholarship-scraper] source failed: ${source.url}`, result.reason);
    }
  });

  return { succeeded: mergeAwards(groups), succeededUrls, failedUrls };
}
