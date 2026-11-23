import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../lib/supabase-admin";
import { getSiteUrl } from "../../lib/site-url";
import { buildSystemPrompt, staticCatalogueAwards, type CatalogueAwardWithQScoutUrl, type SafeProfile } from "../../lib/chat";
import { matchAwardIds, pickRetrieved, retrievalQuery } from "../../lib/rag";
import type { CatalogueAward } from "../../lib/catalogue-matching";

// Bounds per-request payload size/cost sent to Gemini. Independent of this route's
// documented lack of app-level rate limiting (see CLAUDE.md) -- this caps a single
// request's size, not the number of requests.
const MAX_MESSAGES = 50;
const MAX_MESSAGE_LENGTH = 2000;

export type ChatMessage = { role: "user" | "assistant"; text: string };

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    console.error("[chat] Supabase admin client is not configured (missing env vars)");
    return NextResponse.json({ error: "Chat is not configured." }, { status: 500 });
  }

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const geminiApiKey = process.env.GEMINI_API_KEY;
  if (!geminiApiKey) {
    console.error("[chat] GEMINI_API_KEY is not set");
    return NextResponse.json({ error: "Chat is not configured." }, { status: 500 });
  }

  let body: { messages?: ChatMessage[]; profile?: SafeProfile };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length > MAX_MESSAGES || messages.some((message) => typeof message.text !== "string" || message.text.length > MAX_MESSAGE_LENGTH)) {
    return NextResponse.json({ error: "Message too long or conversation too large." }, { status: 400 });
  }
  const profile = body.profile ?? {};
  const latestMessage = messages[messages.length - 1];
  if (!latestMessage || latestMessage.role !== "user") {
    return NextResponse.json({ error: "No message to answer." }, { status: 400 });
  }

  const siteUrl = getSiteUrl();
  let liveAwards: CatalogueAwardWithQScoutUrl[];
  try {
    const catalogueResponse = await fetch(`${siteUrl}/api/scholarships`);
    if (!catalogueResponse.ok) {
      console.error(`[chat] Failed to fetch /api/scholarships: ${catalogueResponse.status}`);
      return NextResponse.json({ error: "Could not load the scholarship catalogue." }, { status: 502 });
    }
    const catalogueData = await catalogueResponse.json();
    liveAwards = catalogueData.scholarships.map((award: CatalogueAward) => ({
      ...award,
      qscoutUrl: `${siteUrl}/scholarships?highlight=${encodeURIComponent(award.id)}&highlightKind=catalogue`,
    }));
  } catch (fetchError) {
    console.error("[chat] Failed to fetch/parse /api/scholarships:", fetchError);
    return NextResponse.json({ error: "Could not load the scholarship catalogue." }, { status: 502 });
  }
  const staticAwards: CatalogueAwardWithQScoutUrl[] = staticCatalogueAwards.map((award) => ({
    ...award,
    qscoutUrl: `${siteUrl}/scholarships?highlight=${encodeURIComponent(award.id)}&highlightKind=static`,
  }));

  // RAG: only the most relevant live awards go to Gemini. Any failure (migration
  // not applied, no embeddings yet, embedding API error) falls back to the full
  // catalogue, so chat is never worse than before. CHAT_RETRIEVAL=full forces it.
  let promptAwards = [...liveAwards, ...staticAwards];
  let usedRetrieval = false;
  if (process.env.CHAT_RETRIEVAL !== "full") {
    try {
      const matchedIds = await matchAwardIds(supabase, geminiApiKey, retrievalQuery(messages));
      const retrieved = pickRetrieved(liveAwards, matchedIds);
      if (retrieved.length === 0) throw new Error("no awards retrieved");
      promptAwards = [...retrieved, ...staticAwards];
      usedRetrieval = true;
    } catch (retrievalError) {
      console.error("[chat] retrieval failed, using full catalogue:", retrievalError);
    }
  }

  const systemPrompt = buildSystemPrompt(promptAwards, profile, { retrieved: usedRetrieval });
  const model = process.env.GEMINI_MODEL || "gemini-3-flash-preview";
  const contents = messages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.text }],
  }));

  try {
    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            // Hard cap on reply length. Keeps answers concise and bounds
            // free-tier token usage regardless of whether the model follows
            // the "be concise" instruction in the system prompt.
            maxOutputTokens: 800,
            // gemini-3-flash-preview is a "thinking" model: without this,
            // it spends part of maxOutputTokens on invisible internal
            // reasoning before writing the actual reply, which can cut the
            // visible answer off mid-sentence. Disable that so the full
            // token budget goes to the answer itself.
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      }
    );
    if (!geminiResponse.ok) {
      console.error(`[chat] Gemini API error: ${geminiResponse.status} ${await geminiResponse.text()}`);
      return NextResponse.json({ error: "Something went wrong. Please try again in a moment." }, { status: 502 });
    }
    const geminiData = await geminiResponse.json();
    const parts = geminiData.candidates?.[0]?.content?.parts;
    const reply = Array.isArray(parts) ? parts.map((part: { text?: string }) => part.text ?? "").join("") : undefined;
    if (!reply) {
      console.error("[chat] Gemini response had no text:", JSON.stringify(geminiData));
      return NextResponse.json({ error: "Something went wrong. Please try again in a moment." }, { status: 502 });
    }
    const finishReason = geminiData.candidates?.[0]?.finishReason;
    if (finishReason === "MAX_TOKENS") {
      console.error("[chat] Gemini reply was truncated by maxOutputTokens");
    }
    return NextResponse.json({ reply });
  } catch (geminiError) {
    console.error("[chat] Failed to call Gemini API:", geminiError);
    return NextResponse.json({ error: "Something went wrong. Please try again in a moment." }, { status: 502 });
  }
}
