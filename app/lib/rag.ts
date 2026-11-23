import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// Server-only: embedTexts/matchAwardIds take the Gemini key and a service-role client.
export const EMBEDDING_MODEL = "gemini-embedding-001";
export const EMBEDDING_DIMENSIONS = 768;
export const RETRIEVAL_COUNT = 8;
// A hung embed must fall back quickly rather than stall chat; 10s leaves room for a 100-item cron batch.
const EMBED_TIMEOUT_MS = 10_000;
const EMBED_BATCH_SIZE = 100; // Gemini batchEmbedContents request limit

type ChatTurn = { role: "user" | "assistant"; text: string };

export function embeddingText(row: { title: string; section: string; audience?: string | null; details: string }): string {
  return [row.title, row.section, row.audience, row.details]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join("\n");
}

export function textHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

// Last two user turns, so a follow-up ("what counts as financial need?")
// still carries the award named one turn earlier.
export function retrievalQuery(messages: ChatTurn[]): string {
  return messages
    .filter((message) => message.role === "user")
    .slice(-2)
    .map((message) => message.text.trim())
    .filter(Boolean)
    .join("\n");
}

export function pickRetrieved<T extends { id: string }>(awards: T[], matchedIds: string[]): T[] {
  const byId = new Map(awards.map((award) => [award.id, award]));
  return matchedIds.flatMap((id) => byId.get(id) ?? []);
}

export async function embedTexts(
  texts: string[],
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
  apiKey: string
): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += EMBED_BATCH_SIZE) {
    const batch = texts.slice(start, start + EMBED_BATCH_SIZE);
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:batchEmbedContents`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
        body: JSON.stringify({
          requests: batch.map((text) => ({
            model: `models/${EMBEDDING_MODEL}`,
            content: { parts: [{ text }] },
            taskType,
            outputDimensionality: EMBEDDING_DIMENSIONS,
          })),
        }),
      }
    );
    if (!response.ok) throw new Error(`Gemini embedding error: ${response.status} ${await response.text()}`);
    const data = (await response.json()) as { embeddings?: { values: number[] }[] };
    if (!data.embeddings || data.embeddings.length !== batch.length) {
      throw new Error("Gemini embedding response did not match the request size");
    }
    vectors.push(...data.embeddings.map((embedding) => embedding.values));
  }
  return vectors;
}

// pgvector accepts the text form "[0.1,0.2,...]", which is exactly JSON.stringify of the array.
export async function matchAwardIds(
  supabase: SupabaseClient,
  apiKey: string,
  query: string,
  count: number = RETRIEVAL_COUNT
): Promise<string[]> {
  const [embedding] = await embedTexts([query], "RETRIEVAL_QUERY", apiKey);
  const { data, error } = await supabase.rpc("match_scholarships", {
    query_embedding: JSON.stringify(embedding),
    match_count: count,
  });
  if (error) throw new Error(`match_scholarships failed: ${error.message}`);
  return ((data ?? []) as { id: string }[]).map((row) => row.id);
}
