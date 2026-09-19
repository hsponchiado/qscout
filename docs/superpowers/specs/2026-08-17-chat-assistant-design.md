# Scholarship chat assistant design

## Problem

QScout currently helps students find scholarships through search, filters, and a deterministic eligibility questionnaire (`app/lib/catalogue-matching.ts`), but there's no way to just ask a free-text question — "what scholarships don't need a separate application?", "am I eligible for anything as a second-year Computing student?" — and get an answer grounded in the same published data the matching engine already reads.

This is being added partly as a portfolio-worthy feature: a chatbot that answers only from real, published scholarship text and cites its source is a genuinely interesting grounding problem, not just an API wrapper, and it extends CLAUDE.md's existing "Accuracy before quantity. Do not invent a requirement, deadline, dollar value, GPA threshold, or eligibility rule" principle into a new surface rather than working against it.

## Scope

**In scope:**
- A floating chat launcher, visible site-wide, only when signed in.
- General free-text Q&A across the entire live catalogue (154+ awards from `/api/scholarships`) plus the static "featured" awards (`app/lib/scholarships-data.ts`).
- Personalization using the student's own profile (program, year, study stage, academic standing, funding amount, application effort, opportunity types, exclusions, interests, skills) — explicitly excluding sensitive fields (name, financial need, residency, eligibility groups).
- Google Gemini as the LLM provider (free tier), called via plain `fetch` to Gemini's REST API — no new SDK dependency.
- A non-streaming, single request/response chat exchange for v1.
- In-browser-only conversation state — no persistence, no new database table.
- A pure, testable prompt-construction layer separate from the I/O (the Gemini call itself).

**Out of scope:**
- Persisted chat history (Supabase-backed, cross-device) — explicit decision to keep this in-browser only for v1.
- Streaming responses — explicit decision to ship non-streaming first; the design doesn't preclude adding it later.
- App-level rate limiting or per-user message caps — explicit decision to rely on Gemini's own free-tier error responses, handled gracefully, rather than building throttling infrastructure at QScout's current scale.
- Vector search / embeddings / a retrieval pipeline — the entire catalogue (~22,000 tokens, confirmed by measuring the live `/api/scholarships` response) fits directly in Gemini's context window, so retrieval infrastructure would add complexity without benefit.
- Any change to the existing deterministic matching engine, eligibility questionnaire, or Saved tab — the chatbot is a new, additive surface, not a replacement for any of them.
- Access for signed-out visitors.

## Design

### Component: `app/components/ChatAssistant.tsx`

A self-contained `"use client"` component, mounted in `app/layout.tsx` alongside the existing `<ThemeToggle />` (same "always mounted globally, self-gates its own visibility" pattern that component already uses). It manages its own auth state via `getSupabaseClient().auth.getUser()`/`onAuthStateChange` and loads the profile via the existing `loadProfile()` helper from `app/lib/profile.ts` — mirroring how `AuthScreen` and `page.tsx` already manage their own Supabase state independently rather than requiring a new shared auth context. Renders nothing (`null`) when signed out.

When signed in, renders a small fixed-position launcher button (visually paired with the existing `.theme-toggle` button in `globals.css` — same corner-anchored, circular, backdrop-blur treatment) that expands into a chat panel: a scrollable message list, a text input, and a persistent disclaimer line above the input: *"QScout is not affiliated with Queen's University. Answers are guidance based on published scholarship info — always confirm on the official page."* Messages are held in local React state (`useState<ChatMessage[]>`) — lost on refresh, by design.

On send, the component POSTs `{ messages: ChatMessage[], profile: SafeProfile }` to `app/api/chat/route.ts` and appends the response (or a friendly error message) to the message list. The input stays enabled and the "send" action isn't left in a stuck loading state on failure — the same lesson learned from the earlier onboarding-hang bug this session, where a failed async action left the UI frozen with no feedback.

### Pure helpers: `app/lib/chat.ts`

Two functions, kept separate from the network/API-key-dependent code so they're unit-testable without a live Gemini call:

```ts
export type SafeProfile = Partial<Pick<StudentProfile,
  "program" | "year" | "studyStage" | "academicStanding" |
  "fundingAmount" | "applicationEffort" | "opportunityTypes" |
  "exclusions" | "interests" | "skills"
>>;

export function buildSafeProfileSubset(profile: StudentProfile): SafeProfile {
  const { program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, exclusions, interests, skills } = profile;
  return { program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, exclusions, interests, skills };
}

export function buildSystemPrompt(catalogue: CatalogueAward[], profile: SafeProfile): string
```

`buildSafeProfileSubset` is the single place that decides which profile fields ever leave the browser for this feature — object-destructuring only the allowed fields means a future field added to `StudentProfile` is excluded by default unless explicitly added here, not included by default. `buildSystemPrompt` assembles: each award's title, section, source URL, and full description text; an explicit accuracy instruction ("only answer using the scholarship information provided below, never invent a deadline, dollar amount, GPA threshold, or eligibility rule that isn't explicitly stated, and say so plainly with a suggestion to check the official page when the answer isn't in the provided data"); an instruction to cite a specific award as a markdown link (`[Award Title](sourceUrl)`) whenever discussing it; and the student's safe profile subset, only when at least one field is non-empty.

### Route: `app/api/chat/route.ts`

A `POST` handler. No existing route in this codebase verifies a user's session token server-side yet (`/api/scholarships` is public; the cron route uses a service-role key with a shared secret, not a per-user session) — this route introduces that check: the client sends its Supabase access token (from `supabase.auth.getSession()`) in an `Authorization: Bearer <token>` header, and the route calls `getSupabaseClient().auth.getUser(token)` — a plain `@supabase/supabase-js` method that validates a given JWT server-side without needing the service-role key or a new package — returning 401 if it's missing or invalid. Parses `{ messages, profile }` from the body, fetches the live catalogue via the same internal `getSiteUrl()` + `/api/scholarships` fetch pattern the deadline-reminders cron route already uses, calls `buildSystemPrompt`, and POSTs to Gemini's `generateContent` REST endpoint via plain `fetch` with the system prompt, conversation history, and new message. Returns `{ reply: string }` on success.

The Gemini model name is read from `process.env.GEMINI_MODEL`, defaulting to `gemini-3-flash-preview` — a current free-tier Gemini Flash model — kept configurable via the env var (not hardcoded with no override) since Google's free-tier model lineup changes over time.

### Error handling

- `GEMINI_API_KEY` unset → route returns a clear "not configured" response; the component shows the same kind of inline setup message `AuthScreen` already shows for an unconfigured Supabase client.
- No signed-in session on the request → 401, generic client-side error.
- The internal catalogue fetch fails, or the Gemini call fails/errors/hits a rate limit → caught, `console.error`'d server-side with enough detail to debug, and a generic friendly "Something went wrong — try again in a moment." shown client-side. No retry loop, no silent hang — the chat input remains usable immediately.

## Testing / verification

A `.mts` self-check (matching this project's existing convention) for `buildSafeProfileSubset` and `buildSystemPrompt`: confirms a profile containing `financialNeed`/`residency`/`eligibilityGroups`/`name` never has those values appear anywhere in `buildSafeProfileSubset`'s output or in the assembled system prompt; confirms every award passed in appears in the prompt with its title and source URL; confirms the accuracy/no-invention instruction text is present.

Manual verification, since the live model call and the UI can't be exercised by a pure self-check:
1. Sign in, confirm the launcher appears; sign out, confirm it disappears.
2. Ask a question with a real, known answer in the catalogue (e.g. about the one award that publishes a dollar amount) and confirm the response cites it with a working link to the official page.
3. Ask a question with no basis in the catalogue and confirm the response says so honestly rather than inventing an answer.
4. Confirm the non-affiliation disclaimer is always visible in the chat panel.
5. As a signed-in student with a complete profile, ask a personalization-dependent question ("what am I eligible for?") without restating program/year in the message, and confirm the answer reflects the stored profile.
6. Open the browser's network tab while sending a message and confirm the outgoing request body never contains `financialNeed`, `residency`, `eligibilityGroups`, or `name` — a genuine runtime check, not just a code-level guarantee.
7. Temporarily unset `GEMINI_API_KEY` locally and confirm the "not configured" state renders instead of a broken/stuck chat.
