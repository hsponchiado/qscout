// Run with: npx tsx scripts/eval-retrieval.mts
// Read-only. Needs .env.local with NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY,
// and embeddings already backfilled by the scrape cron.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { buildSystemPrompt, staticCatalogueAwards, type CatalogueAwardWithQScoutUrl } from "../app/lib/chat.ts";
import { matchAwardIds, pickRetrieved, retrievalQuery, RETRIEVAL_COUNT } from "../app/lib/rag.ts";

process.loadEnvFile(".env.local");
const apiKey = process.env.GEMINI_API_KEY!;
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const CHAT_MODEL = process.env.GEMINI_MODEL || "gemini-3-flash-preview";

type Question = { category: string; question: string; previous?: string; expected: string[] };
const questions: Question[] = JSON.parse(readFileSync(new URL("./eval-retrieval-questions.json", import.meta.url), "utf8"));

const { data: rows, error } = await supabase
  .from("scholarships")
  .select("id, section, title, details, source_url, source_label, application_required")
  .eq("is_active", true);
if (error || !rows) throw new Error(`could not load scholarships: ${error?.message}`);
const site = "https://qscout.vercel.app";
const live: CatalogueAwardWithQScoutUrl[] = rows.map((row) => ({
  id: row.id, section: row.section, title: row.title, details: row.details,
  sourceUrl: row.source_url, sourceLabel: row.source_label, applicationRequired: row.application_required,
  qscoutUrl: `${site}/scholarships?highlight=${encodeURIComponent(row.id)}&highlightKind=catalogue`,
}));
const statics: CatalogueAwardWithQScoutUrl[] = staticCatalogueAwards.map((award) => ({
  ...award, qscoutUrl: `${site}/scholarships?highlight=${encodeURIComponent(award.id)}&highlightKind=static`,
}));

const unknownIds = questions.flatMap((q) => q.expected).filter((id) => !live.some((award) => award.id === id));
if (unknownIds.length > 0) throw new Error(`expected ids not in the live catalogue: ${unknownIds.join(", ")}`);

async function countTokens(text: string): Promise<number> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${CHAT_MODEL}:countTokens`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ contents: [{ parts: [{ text }] }] }),
  });
  if (!response.ok) throw new Error(`countTokens ${response.status} ${await response.text()}`);
  return ((await response.json()) as { totalTokens: number }).totalTokens;
}

const fullTokens = await countTokens(buildSystemPrompt([...live, ...statics], {}));
const ranks: (number | null)[] = [];
const ragTokens: number[] = [];
for (const q of questions) {
  const turns = [...(q.previous ? [{ role: "user" as const, text: q.previous }] : []), { role: "user" as const, text: q.question }];
  const ids = await matchAwardIds(supabase, apiKey, retrievalQuery(turns), RETRIEVAL_COUNT);
  const index = ids.findIndex((id) => q.expected.includes(id));
  const rank = index === -1 ? null : index + 1;
  ranks.push(rank);
  ragTokens.push(await countTokens(buildSystemPrompt([...pickRetrieved(live, ids), ...statics], {}, { retrieved: true })));
  console.log(`${rank === null ? "MISS" : `#${rank}  `} [${q.category}] ${q.question}`);
}

const recallAt = (k: number) => ranks.filter((rank) => rank !== null && rank <= k).length / ranks.length;
const mrr = ranks.reduce((sum, rank) => sum + (rank ? 1 / rank : 0), 0) / ranks.length;
const avgRag = Math.round(ragTokens.reduce((a, b) => a + b, 0) / ragTokens.length);
console.log(`\nQuestions: ${ranks.length}`);
console.log(`recall@1 ${(recallAt(1) * 100).toFixed(1)}%  recall@5 ${(recallAt(5) * 100).toFixed(1)}%  recall@${RETRIEVAL_COUNT} ${(recallAt(RETRIEVAL_COUNT) * 100).toFixed(1)}%  MRR ${mrr.toFixed(3)}`);
console.log(`System prompt tokens: full ${fullTokens}, RAG avg ${avgRag} (${(100 - (avgRag / fullTokens) * 100).toFixed(1)}% fewer)`);
for (const category of [...new Set(questions.map((q) => q.category))]) {
  const inCategory = ranks.filter((_, i) => questions[i].category === category);
  const hits = inCategory.filter((rank) => rank !== null && rank <= RETRIEVAL_COUNT).length;
  console.log(`  ${category}: ${hits}/${inCategory.length} found in top ${RETRIEVAL_COUNT}`);
}
