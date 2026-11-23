# Chat assistant RAG (retrieval) — design

Date: 2026-11-23
Status: approved in conversation, pending spec review

## Goal

Replace "send the whole catalogue in every chat request" with retrieval: embed each award once, and per question send only the most relevant awards to Gemini. Measure it against the current full-context approach with a repeatable eval so the result is a real, quotable number.

Non-goals: hybrid keyword search, reranking, streaming, persisted chat history, Gemini 503 retry. Hybrid search is the planned phase 2 if the eval shows weak recall on award-name questions.

## Current state

`app/api/chat/route.ts` fetches `/api/scholarships` (~210 live awards), appends the 11 static awards from `app/lib/scholarships-data.ts`, and passes all of them to `buildSystemPrompt` (`app/lib/chat.ts`), roughly 22,000 tokens per request. Live awards are persisted in the Supabase `scholarships` table by the `scrape-scholarships` cron.

## Design

### 1. Data (Supabase, `supabase/schema.sql`)

- `create extension if not exists vector;`
- `alter table scholarships add column if not exists embedding vector(768);`
- `alter table scholarships add column if not exists embedded_text_hash text;`
- SQL function `match_scholarships(query_embedding vector(768), match_count int)` returning `(id text, similarity float)`: cosine similarity (`1 - (embedding <=> query_embedding)`) over rows where `is_active` and `embedding is not null`, ordered by distance, limited to `match_count`. Plain (security invoker) function: the table is already public-read under RLS, and the vectors contain only public award text.
- No vector index: ~210 rows, a sequential scan is fast. Add HNSW only if the catalogue grows past a few thousand rows.
- Manual migration in the Supabase SQL editor, like every other schema change. Safe to apply before or after deploy because of the fallback in section 3.

### 2. Indexing (`app/api/cron/scrape-scholarships/route.ts`)

- After the existing upsert and deactivation, select active rows' `id, section, title, details, audience, embedded_text_hash`.
- For each row compute `embeddingText(row)` and `textHash(text)`; keep rows whose hash differs from `embedded_text_hash` (covers new rows and changed text).
- Embed those in batches of up to 100 with Gemini `gemini-embedding-001` `batchEmbedContents`, `taskType: "RETRIEVAL_DOCUMENT"`, `outputDimensionality: 768`. Write `embedding` and `embedded_text_hash` back per row.
- Embedding errors are logged and reported in the cron response (`embedded`, `embedFailed`), never fail the scrape.
- Backfill = trigger the cron once after the migration.
- Embedding model is a constant in `app/lib/rag.ts`, not an env var.

### 3. Retrieval (`app/api/chat/route.ts`)

- Catalogue loading stays as today (needed for the award objects and `qscoutUrl`).
- If `process.env.CHAT_RETRIEVAL !== "full"`:
  - query text = `retrievalQuery(messages)`: the last two user messages joined with a newline (so a follow-up like "what would be an example of demonstrating financial need?" still carries the award named in the previous turn).
  - embed with `taskType: "RETRIEVAL_QUERY"`, call `match_scholarships` with `match_count = 8` via the admin client.
  - context = catalogue awards whose id is in the result, in similarity order, plus all 11 static awards (always included; small and curated).
- On any retrieval failure (missing RPC/columns, no embeddings yet, empty result, Gemini embedding error): log `[chat] retrieval failed, using full catalogue` and use the full catalogue, i.e. today's behaviour.
- `CHAT_RETRIEVAL=full` forces the old path: a rollback switch and the eval baseline.
- `buildSystemPrompt`, grounding rules, link format and the safe-profile whitelist are unchanged.

### 4. Pure helpers (`app/lib/rag.ts`)

- `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS = 768`, `RETRIEVAL_COUNT = 8`.
- `embeddingText({ title, section, audience, details })`: newline-joined non-empty fields.
- `textHash(text)`: SHA-256 hex (`node:crypto`).
- `retrievalQuery(messages)`: last two user-role texts, trimmed.
- `embedTexts(texts, taskType, apiKey)`: Gemini `batchEmbedContents` via plain `fetch` (no SDK, matching the existing chat route).
- Self-check `scripts/check-rag.mts` (`npx tsx`) covers the pure functions (not the network call).

### 5. Eval (`scripts/eval-retrieval.mts`, `scripts/eval-retrieval-questions.json`)

- ~40 hand-written questions, each with `expected: string[]` of catalogue award ids. Categories: by award name, by need/situation, by program/faculty, follow-up pairs. Off-topic questions are left out: declining them is the system prompt's job, not retrieval's.
- For each question: embed, call `match_scholarships` with k = 8, record the rank of the first expected id.
- Reports recall@1, recall@5, recall@8, MRR, per-category hit counts, and average prompt tokens for RAG vs full context (Gemini `countTokens` on the system prompt built each way).
- Needs live Supabase (service role) and `GEMINI_API_KEY`; run by hand, read-only. Results are recorded in this spec under "Results".

## Error handling summary

| Failure | Behaviour |
| --- | --- |
| Migration not applied | Retrieval errors, chat falls back to full catalogue |
| Embedding call fails in cron | Rows keep old (or no) vectors; reported in cron JSON |
| Query embedding fails in chat | Full-catalogue fallback |
| Award has no embedding yet | Not retrievable until next cron; static awards always present |

## Verification

- `npx tsx scripts/check-rag.mts`, `npx tsx scripts/check-chat-prompt.mts`, `node scripts/check-schema-rls-coverage.mts`, `npm run build`, `npm run lint`.
- Apply migration, run cron, confirm `embedding` populated for all active rows.
- Ask the chat about the Susan Anderson International Student Bursary and a follow-up; confirm a correct cited link, and confirm the request still works with `CHAT_RETRIEVAL=full`.
- Run the eval and record results.

## Results

Run 2026-11-23 against the live project: 203 active awards, all embedded.

- 40 questions: 10 name, 12 need, 10 program, 8 follow-up.
- recall@1 82.5%, recall@5 100.0%, recall@8 100.0%, MRR 0.891.
- Per category, found in the top 8: name 10/10, need 12/12, program 10/10, follow-up 8/8.
- System prompt tokens (Gemini countTokens): full catalogue 43,184; RAG average 4,355 (89.9% fewer).

Caveats: two `name` questions are near-verbatim titles, and follow-up `previous` turns mostly name the award, so name and follow-up recall are somewhat optimistic. Stub awards whose published text is only a cross-listing sentence can't be retrieved by content.
