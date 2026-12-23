import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "../../lib/supabase-admin";
import { getSiteUrl } from "../../lib/site-url";
import { buildSystemPrompt, staticCatalogueAwards, type CatalogueAwardWithQScoutUrl, type SafeProfile } from "../../lib/chat";
import { CHAT_USER_LIMIT, CHAT_WINDOW_SECONDS, chatThrottleIdentifier, checkThrottle } from "../../lib/auth-throttle";
import { matchAwardIds, pickRetrieved, retrievalQuery } from "../../lib/rag";
import type { CatalogueAward } from "../../lib/catalogue-matching";

// Bounds per-request payload size/cost sent to Gemini. The number of requests is
// capped separately, per account, by checkThrottle below.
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

  // After validation, so a rejected request costs nothing; before any Gemini call.
  const throttle = await checkThrottle(chatThrottleIdentifier(userData.user.id), CHAT_USER_LIMIT, CHAT_WINDOW_SECONDS);
  if (!throttle.allowed) {
    const minutes = Math.max(1, Math.ceil(throttle.retryAfterSeconds / 60));
    return NextResponse.json(
      { error: `You've reached the limit of ${CHAT_USER_LIMIT} messages an hour. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` },
      { status: 429, headers: { "Retry-After": String(throttle.retryAfterSeconds) } }
    );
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
  // Gemini Interactions API. The older models/:generateContent endpoint started
  // returning 404 for every model on this project's key (Nov 2026), while this
  // endpoint works. Stateless: the full history is resent each turn as steps.
  const input = messages.map((message) => ({
    type: message.role === "assistant" ? "model_output" : "user_input",
    content: [{ type: "text", text: message.text }],
  }));
  const requestBody = JSON.stringify({
    model,
    system_instruction: systemPrompt,
    input,
    // Don't keep conversations on Google's side; nothing here needs them later.
    store: false,
    generation_config: {
      // Hard cap on reply length. Keeps answers concise and bounds free-tier
      // token usage regardless of whether the model follows "be concise".
      max_output_tokens: 800,
      // Gemini 3 models think before answering, and thinking tokens count
      // against max_output_tokens, which can cut the visible answer off.
      // "minimal" is the lowest level the API offers.
      thinking_level: "minimal",
    },
  });

  try {
    const callGemini = () =>
      fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": geminiApiKey },
        body: requestBody,
      });
    let geminiResponse = await callGemini();
    // 503 "high demand" is common on the free tier and usually clears in
    // seconds; one retry turns most of them into an answer.
    if (geminiResponse.status === 503) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      geminiResponse = await callGemini();
    }
    if (!geminiResponse.ok) {
      console.error(`[chat] Gemini API error: ${geminiResponse.status} ${await geminiResponse.text()}`);
      return NextResponse.json({ error: "Something went wrong. Please try again in a moment." }, { status: 502 });
    }
    const geminiData = await geminiResponse.json();
    // Replies come back as steps; "thought" steps are internal reasoning, only
    // "model_output" steps hold the answer.
    const steps: { type?: string; content?: { type?: string; text?: string }[] }[] = Array.isArray(geminiData.steps) ? geminiData.steps : [];
    const reply = steps
      .filter((step) => step.type === "model_output")
      .flatMap((step) => step.content ?? [])
      .map((block) => (block.type === "text" ? block.text ?? "" : ""))
      .join("");
    if (!reply) {
      console.error("[chat] Gemini response had no text:", JSON.stringify(geminiData));
      return NextResponse.json({ error: "Something went wrong. Please try again in a moment." }, { status: 502 });
    }
    if (geminiData.status === "incomplete") {
      console.error("[chat] Gemini reply was truncated by max_output_tokens");
    }
    return NextResponse.json({ reply });
  } catch (geminiError) {
    console.error("[chat] Failed to call Gemini API:", geminiError);
    return NextResponse.json({ error: "Something went wrong. Please try again in a moment." }, { status: 502 });
  }
}
