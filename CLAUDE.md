# QScout Development Guide

This file is the working source of truth for coding agents contributing to QScout. Read it before making changes. The existing `README.md` contains older product decisions and should not be treated as authoritative where it conflicts with this document.

## Product purpose

QScout is a scholarship discovery and eligibility assistant built specifically for Queen's University students. It helps students:

- discover scholarships, bursaries, awards, and other funding routes;
- narrow a large catalogue using information already supplied in onboarding;
- understand published requirements without immediately leaving QScout;
- answer scholarship-specific questions only when additional information is needed;
- distinguish strong matches from awards that still need review; and
- continue to the official Queen's page once a likely match has been identified.

QScout is scholarship-only. Do not reintroduce internships, jobs, research openings, clubs, events, or general opportunity feeds into the primary product.

QScout is not affiliated with, endorsed by, or operated by Queen's University. Product language may say “Built for Queen's students,” but must not imply official university status. Eligibility results are guidance, not final award decisions. The official scholarship description and the awarding institution always remain authoritative.

## Product principles

1. **Accuracy before quantity.** Do not invent a requirement, deadline, dollar value, GPA threshold, or eligibility rule.
2. **Explain every question.** A scholarship-specific question must show the published information that caused QScout to ask it. For example, a GPA question must display the actual average or GPA when one is published. If the source gives no number, state that clearly or omit the question.
3. **Reuse profile answers.** Do not ask for information that the student already supplied during onboarding or in settings.
4. **Ask only relevant follow-ups.** Scholarships that clearly fail a known hard condition should not ask extra eligibility questions.
5. **Treat uncertainty honestly.** “I'm not sure” should normally keep an award in “Needs review”; it should not silently become a positive match or a hard rejection.
6. **Keep the official source accessible.** Strong matches should include a clear link to the relevant official Queen's scholarship source.
7. **Handle sensitive answers carefully.** Identity, residency, financial-need, disability, and similar answers must remain optional where possible and should never be exposed publicly.

## Current technology

- Next.js 15 App Router
- React 19
- TypeScript
- Supabase PostgreSQL and Supabase Auth
- Resend for transactional email (deadline reminders, sign-up confirmation codes), called via plain `fetch` rather than the `resend` SDK
- Google Gemini API for the grounded chat assistant, called via plain `fetch` rather than an SDK
- GSAP for navigation and carousel animation
- Lucide React for icons
- Three.js and React Three Fiber for animated Silk backgrounds
- CSS in `app/globals.css` and component-level class names

## Local setup

Install and run the frontend:

```bash
npm install
npm run dev
```

Next.js normally starts at `http://localhost:3000`. If port 3000 is occupied, stop the existing process or use the alternate port printed in the terminal.

Required local environment variables belong in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=your-supabase-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-publishable-key
```

The base app runs with just those two. Additional features need their own variables (see `.env.example` for the full list):

- `SUPABASE_SERVICE_ROLE_KEY` — server-only Supabase client (`app/lib/supabase-admin.ts`), used by the reminder cron and the chat route's session verification. Bypasses Row Level Security; never expose it as `NEXT_PUBLIC_`.
- `RESEND_API_KEY`, `REMINDER_EMAIL_FROM`, `CRON_SECRET`, `SITE_URL` — deadline reminder emails (`app/api/cron/deadline-reminders/route.ts`). `SITE_URL` (`https://qscout.vercel.app` in production) is also **required for password reset**: `/api/auth/send-reset` builds the reset link's `redirectTo` from it (falling back to `https://$VERCEL_PROJECT_PRODUCTION_URL`, then `getSiteUrl()`), and an origin not on Supabase's Redirect URLs list sends the student to `/` instead of the reset form.
- `GEMINI_API_KEY`, `GEMINI_MODEL` — the chat assistant (`app/api/chat/route.ts`); `GEMINI_MODEL` defaults to `gemini-3-flash-preview` if unset.
- `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` — PostHog product analytics (`app/components/PostHogProvider.tsx`), mounted globally in `app/layout.tsx`. Both are safe as `NEXT_PUBLIC_` — a PostHog project API key is a write-only ingestion key, meant to be public in client bundles. `NEXT_PUBLIC_POSTHOG_HOST` defaults to `https://us.i.posthog.com` in code if unset. If `NEXT_PUBLIC_POSTHOG_KEY` is not set, analytics silently no-ops — no init call, no network request.

Never commit `.env.local`, secret keys, service-role keys, SMTP credentials, or passwords. Only browser-safe keys — the Supabase publishable/anon key and the PostHog project API key — belong in a `NEXT_PUBLIC_` variable.

## Important routes

| Route | Purpose |
| --- | --- |
| `/` | Authentication, onboarding, and the scholarship-focused home experience |
| `/scholarships` | Searchable, ranked scholarship catalogue and match workspace, including a Saved tab |
| `/compare` | `?items=static:<id>,catalogue:<id>` (max 3). Side-by-side requirements, amount, deadline, how to apply, documents. Guests allowed; signed-in students with a profile also see per-requirement statuses for catalogue awards. Not in the nav or sitemap; reached from the sticky "Compare (n)" bar on `/scholarships` |
| `/eligibility` | Scholarship-specific eligibility questions and results |
| `/settings` | Update profile and scholarship matching answers; sign out |
| `/tracker` | Application tracker: every saved award on a deadline timeline (this academic year's months, then "No deadline found") with a 4-step stage stepper (To apply, Drafting, Submitted, Result) and quick links. Account-only, so it's not in the sitemap |
| `/why-qscout` | Explains what QScout is, how matching works, and that it is not an official Queen's product |
| `/legal` | Terms of Service and Privacy Policy |
| `/sitemap.xml` | Next.js-generated sitemap (`app/sitemap.ts`) listing only public, indexable pages — `/`, `/scholarships`, `/why-qscout`, `/legal`. Deliberately excludes `/settings` (account-only), `/scholarship` (a redirect), and `/eligibility`/`/scholarship-check` (empty without query params), and `/reset-password` (only reachable from a reset email; also `noindex` via `app/reset-password/layout.tsx`) |
| `/api/scholarships` | Fetch and parse the public Queen's current-student scholarship catalogue |
| `/api/chat` | Signed-in-only chat assistant endpoint, grounded in the live catalogue via Gemini |
| `/api/auth/send-otp` | Public, unauthenticated (necessarily — called before an account exists). Requests and resends the sign-up confirmation code: rate-limits per email and per IP, then performs the Supabase `signUp`/`resend` itself, so spending throttle budget always costs a real email |
| `/api/auth/send-reset` | Public, unauthenticated. Sends a password-reset link: consumes the same per-email/per-IP throttle as `send-otp` (separate `email-reset:` namespace, same limits) and then calls Supabase `resetPasswordForEmail` with `redirectTo` = the first of `SITE_URL`, `https://$VERCEL_PROJECT_PRODUCTION_URL`, `getSiteUrl()` (trailing slash stripped) + `/reset-password`. Always answers "If an account exists for that email, we've sent a reset link." (200) — except 400 for malformed input and 429 when throttled — so it can't be used to probe which emails have accounts |
| `/reset-password` | Lands from the reset email: confirms a recovery session, then lets the student set a new password (see Authentication) |
| `/api/cron/deadline-reminders` | Vercel Cron target that emails a one-time reminder ~7 days before a saved scholarship's deadline |
| `/scholarship` | Compatibility redirect to the scholarship section on the home page |
| `/scholarship-check` | Older compatibility route for the eligibility experience |

The legacy general-opportunity routes (`/applications`, `/closing-soon`, `/new-this-week`, `/saved-opportunities`) and the old Python/FastAPI opportunity collector (`backend/`) have been removed from the repository. Do not reintroduce them without an explicit request.

## Key files

| File | Responsibility |
| --- | --- |
| `app/page.tsx` | Main authentication, onboarding, and — for a signed-in, onboarded student — the home action list: greeting, tally, and the three action blocks (deadlines, one answer away, new since last visit) |
| `app/lib/compare.ts` | Pure helpers for `/compare`: `parseCompareItems` (dedupe, max 3, unknown kinds/ids reported in `skipped`) and `buildCompareColumn` (published values only; unknowns labelled "Amount not published", "Date unconfirmed", "None listed"). Selection state lives in `/scholarships` component state and the compare URL only. Self-checked by `scripts/check-compare.mts` (`npx tsx`) |
| `app/lib/home-actions.ts` | Pure derivation helpers behind the home action blocks (`deadlineRows`, `quickWinRows`, `newMatchRows`, `subheadCount`). No fetch, no `window`, no React — `app/page.tsx` loads the data and passes it in. Self-checked by `scripts/check-home-actions.mts` (run with `npx tsx`) |
| `app/tracker/page.tsx` | Application tracker page: loads saved awards, the static list and the live catalogue, and writes stages through `setApplicationStatus`. Picking Result only reveals Awarded / Not awarded; nothing saves until one is chosen. Styled by `app/tracker/tracker.module.css` over the shared `grainient` |
| `app/lib/tracker.ts` | Pure tracker derivation: stage mapping onto the stored `application_status` values, rows with a derived (never stored) Missed state, and month grouping via `academicYearDeadline` (`app/lib/deadline.ts`, never rolled forward). Self-checked by `scripts/check-tracker.mts` (run with `npx tsx`) |
| `app/components/AuthScreen.tsx` | Sign-up and sign-in; sign-up confirmation is a 6-digit code (Supabase OTP, not a magic link — see Authentication below) |
| `app/components/DepthCarousel.tsx` | Generic, reusable 3D-stacked carousel (gsap-driven; drag/wheel/keyboard/dot/arrow navigation), ported from reactbits.dev's Depth Carousel with a `renderItem` render-prop replacing its image-only content model. Scholarship-agnostic by design — `ScholarshipTeaser.tsx` is its only current consumer but nothing in this file references scholarships |
| `app/components/ScholarshipTeaser.tsx` | Signed-out landing screen shown before `AuthScreen`: a `DepthCarousel` of real, live/static scholarship samples (no personalization, no eligibility claims) ending in "Create an account to continue" / "Sign in" |
| `app/lib/teaser-cards.ts` | Pure helpers that normalize static + live catalogue awards into the teaser's stripped-down card shape and pick a random subset; self-checked by `scripts/check-teaser-cards.mts` |
| `app/components/Onboarding.tsx` | Five-step scholarship-focused onboarding form, resumax.ai-inspired layout (see Onboarding below) |
| `app/components/CardNav.tsx` | Animated QScout navigation |
| `app/components/ChatAssistant.tsx` | Floating, signed-in-and-onboarded-only chat assistant launcher and panel (see Chat assistant below) |
| `app/components/ProductTour.tsx` | Reusable spotlight-style guided tour overlay, mounted once on the home page and once on `/scholarships` (see Guided product tour below) |
| `app/components/SilkBackground.tsx` | Reusable React Three Fiber Silk shader background (blue). No route currently renders it — `/why-qscout` still carries the `.why-qscout-page > .silk-background` CSS hooks, and `/scholarships` used it until its background was switched to the shared `grainient` wash |
| `app/components/AuroraBackground.tsx` | Reusable React Three Fiber "Aurora" shader background (ported from reactbits.dev's `ogl`-based Aurora onto this repo's existing three.js/R3F pipeline rather than adding the `ogl` dependency; used on `/eligibility`) |
| `app/scholarships/page.tsx` | Catalogue loading, filtering, ranking, search, pagination, saved-tab deadline sorting, and scholarship cards |
| `app/scholarship-check/page.tsx` | Eligibility questionnaire, validation, persistence, and match result |
| `app/eligibility/page.tsx` | Public eligibility route entry point |
| `app/settings/page.tsx` | Editable scholarship profile settings and account sign-out; styled by `app/settings/settings.module.css` (one card per concern on a full-width 1240px grid, over the same `grainient` canvas the home page renders, with a sticky save bar) — it no longer uses the `settings-*` rules in `app/globals.css`, which are now dead |
| `app/why-qscout/page.tsx` | Static "what is QScout" explainer page |
| `app/api/scholarships/route.ts` | Server-side Queen's catalogue fetcher and HTML parser |
| `app/api/chat/route.ts` | Chat assistant API route: verifies the caller's Supabase session, fetches the live catalogue, calls Gemini |
| `app/api/cron/deadline-reminders/route.ts` | Daily cron job: finds saved awards due within 7 days and emails a one-time reminder via Resend |
| `app/lib/application-guide.ts` | Pure `applicationType(award)` (`automatic` / `nomination` / `application` / `unknown`, shown as "No application needed" / "Nomination required" / "Apply" / "Check the official page") and `howToApply(award)` (destination, published steps only, documents, next action) for static and catalogue awards. Catalogue classification: `applicationRequired` false is automatic; a student-apply sentence beats nomination wording; **`unknown` means the award text gives no application or nomination instructions** (shown as "Check the official page", never guessed). Catalogue steps are only sentences from the award text (recipient/selection sentences excluded). Static awards carry optional `applicationType`, `steps` and `documents` fields on `ScholarshipDefinition` (`app/lib/scholarships-data.ts`), set only from fetched official pages (General Bursary, Admission Bursaries, Commitment Bursary). Self-checked by `scripts/check-application-guide.mts` (`npx tsx`) |
| `app/components/HowToApply.tsx` | Renders a `howToApply` result (type label, steps, documents, next action + official link); used on `/eligibility` and inside each scholarship card's expanded panel. Styled by the global `.how-to-apply*` rules in `app/globals.css` |
| `app/lib/catalogue-matching.ts` | Deterministic, sentence-scoped rule matching that generates and evaluates eligibility questions for live catalogue awards, each with a quoted published-wording evidence sentence |
| `app/lib/chat.ts` | Pure chat prompt-building helpers: the privacy-safe profile subset sent to Gemini, and the grounding/anti-hallucination system prompt |
| `app/lib/deadline-reminders.ts` | Pure decision function for which saved awards currently qualify for a reminder |
| `app/lib/reminder-email.ts` | Reminder email content and Resend send call |
| `app/lib/saved-scholarships.ts` | Supabase-backed saved-scholarship persistence |
| `app/lib/deadline.ts` | Best-effort deadline extraction, sort-key, and date-resolution helpers |
| `app/lib/award-facts.ts` | Pure per-award facts for `/scholarships`: deadline status (`Open`/`Closed`/`Date unconfirmed`, judged with `academicYearDeadline`, never rolled forward), cycle label ("2026–27 cycle", Sept–Aug), published amounts (`parseAmount`: largest `$` figure, used only for the amount filter and relevance bucket, so a range sits in its upper-bound bucket; threshold sentences and funder-wide totals like CNF's "distributes over $400,000 annually across all" are skipped. `amountLabel`/`amountDisplay` is what every surface shows — cards, teaser, `/compare`, `/eligibility` — `$X` only when exactly one distinct figure is published, a published range verbatim, else "See published amount"; static awards show their published `value` phrase; no figure → "Amount not published"), provenance ("Verified on official page" only for a hand-verified deadline — the General Bursary; "How to apply verified on official page" for other static awards with curated `steps`; else "From the published description"), and the General Bursary's hand-verified Oct 31 / Feb 15 / Aug 4 cycles. This is the single source of truth for "Closed"; the card dim/sink, sort, and Add-to-calendar gate all read it. Self-checked by `scripts/check-award-facts.mts` (`npx tsx`) |
| `app/lib/ics.ts` | Pure builder for a single RFC 5545 `.ics` all-day calendar event from a saved award's resolved deadline — never invents a time-of-day, discloses in the event description that the deadline is QScout's best-effort extraction, not an official confirmation. Self-checked by `scripts/check-ics.mts` |
| `app/lib/profile.ts` | Supabase profile loading and saving, including legacy-schema fallback |
| `app/lib/scholarship-profile.ts` | Shared scholarship profile options and types |
| `app/lib/supabase-admin.ts` | Server-only Supabase client using the service-role key; never import from client code |
| `app/lib/application-guide.ts` (routes) | `applicationRoute`/`routeGroups`/`routeContext` detect shared application routes only from published text: "Awards with Separate Application form" (id `awards-separate-application-form`), "cross listed with Named General Bursaries" and the static General Bursary (id `general-bursary-solus`, verified Queen's quote). `HowToApply` shows one short line plus a `<details>` of the other awards; it must never imply multiple guaranteed payouts or separate applications. Live: 11 form awards, 24 named bursaries. Self-checked by `scripts/check-application-guide.mts` |
| `app/lib/auth-throttle.ts` | Server-only: calls the `check_auth_throttle` Postgres RPC (via `supabase-admin.ts`) to cap pre-auth OTP and password-reset requests per email and per IP; fails open if the RPC or admin client is unavailable. Never import from client code — `AuthScreen.tsx` requests codes through `/api/auth/send-otp` and reset links through `/api/auth/send-reset` instead. Self-checked by `scripts/check-auth-throttle.mts` (identifier/constant logic, plus static assertions that `/api/auth/send-otp` and `/api/auth/send-reset` each consume the throttle before sending and that no other file requests codes or reset links straight from the browser — the RPC call itself needs a live database, consistent with this repo's other Supabase-touching code) |
| `app/reset-password/page.tsx` | Password-reset landing page: checking / form / success / expired-or-invalid / error states. Styled with `AuthScreen.module.css`; `layout.tsx` beside it sets `robots: noindex` |
| `app/lib/analytics-privacy.ts` | Pure PostHog `before_send` sanitiser that keeps auth tokens in URLs out of analytics (see the PostHog note in Known limitations). Self-checked by `scripts/check-analytics-privacy.mts` |
| `app/lib/site-url.ts` | Resolves the app's own base URL for server-to-server requests (cron, chat) |
| `app/sitemap.ts` | Next.js sitemap generator; see `/sitemap.xml` above |
| `supabase/schema.sql` | Database schema; Row Level Security is enabled on every table, scoped to `auth.uid()` where a table has an owner column |
| `public/qscout-logo.png` | Wide wordmark logo (2591×1294) — used in-app (nav, cards); too wide to work as a favicon |
| `public/qscout-icon.png` | Square "qs" monogram (1254×1254, rounded corners baked into the PNG) — used as the browser-tab favicon (`app/layout.tsx` metadata) |
| `docs/email-templates/confirm-signup.html` | Branded HTML for Supabase's "Confirm signup" OTP email — tracked here for version control, but **not auto-deployed**; must be manually pasted into the Supabase dashboard (Authentication → Email Templates → Confirm signup) after any edit |

## Scholarship data flow

```text
Queen's public scholarship page
        ↓
/api/scholarships (fetch, parse, clean, deduplicate, cache)
        ↓
/scholarships catalogue
        ↓
profile-based deterministic ranking
        ↓
Strong match / Needs review / not recommended
        ↓
/eligibility for unanswered scholarship-specific conditions
        ↓
official Queen's source for confirmation or application
```

The current primary catalogue source is:

`https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards`

The API route is cached with a one-day revalidation period. The parser relies on the structure of the public HTML page, so changes to Queen's markup can break extraction. Parser changes should be tested against real representative headings and descriptions.

A source's `sectionAllowlist` must name the section **as `parseAwards` assigns it**, which is the innermost heading above the award — an accordion category (`<h3 class="mb-0">`) counts as a section boundary just like an `<h2>`. Allowlisting the outer `<h2>` when the awards actually sit under an accordion inside it matches nothing, and `fetchSource` then throws `No scholarship headings found` for that whole source. Two of the four sources were silently failing this way (39 awards missing) until the allowlists were corrected to `"Automatic Named Admission Awards"` and `["Automatic Awards", "Faculty Specific"]`. When a source fails, its existing rows are deliberately left active and frozen rather than deactivated, so this kind of breakage is invisible in the UI — check `failedUrls` in the cron response, not the award count.

A catalogue award's `sourceUrl` is a **deep link, not the plain page URL**: Queen's marks most awards with an empty anchor inside the heading (`<h3><a id="minkler-f-w" …></a>F. W. Minkler Award</h3>`), the parser captures that id, and `fetchSource` appends it as a fragment. The source page's own script expands the surrounding collapsed accordion when the fragment is present, so "View official Queen's scholarship page" lands on the award instead of the top of a ~6,000px list. 136 of 160 awards currently carry one; a heading with no anchor keeps the plain page URL. Because of this, **never compare a stored `source_url` to a source page URL with `===` or a `Set.has`** — `computeDeactivationIds` (`app/lib/scholarship-sync.ts`) strips the fragment from both sides first, and without that every row would look like it belonged to a source that did not run, so a scrape would silently stop deactivating removed awards. Self-checked by `scripts/check-scholarship-sync.mts`.

## Matching model

Matching is currently deterministic and rules-based, not AI-generated. It uses available profile information such as:

- program and year;
- study stage;
- academic standing;
- financial need;
- citizenship or residency;
- optional eligibility groups;
- preferred funding amount.

The catalogue should present strong matches before items needing review. A result must not be labelled a strong match merely because it contains generic scholarship wording. Hard requirements should be supported by published evidence.

When generating scholarship-specific questions:

- quote or concisely display the relevant published requirement beside the question;
- do not ask a generic GPA question unless the source actually describes an academic condition;
- include the exact threshold when the source publishes one;
- do not infer protected identity, citizenship, financial need, disability, Indigenous identity, or athletic status;
- use profile data instead of repeating onboarding questions; and
- preserve an honest “Needs review” state when the source is ambiguous.

**Eligibility model (`catalogueEligibility`, `app/lib/catalogue-matching.ts`).** This is the single source of truth for a catalogue award's status; `catalogueEvaluation`, `findQuickWins`, `/scholarships`, and `/eligibility` all route through it, so they can never disagree. `catalogueConditions(award)` splits the award's published sentences into three kinds: **mandatory requirements**, **selection preferences** (criteria used to choose among eligible applicants: anything after "preference"/"priority"/"consideration will be given", and merit signals (academic, impact, experience) inside an "on the basis of …" clause up to the recipient phrase, e.g. "on the basis of academic excellence *to students in X*"), and **application materials** (`applicationMaterialRules`, below). Every keyword hit in a sentence is examined, so a merit word inside an "on the basis of" clause can't hide a later mandatory mention ("a cumulative GPA in the top 5%"); tie-breaker sentences ("… the deciding factor") are preferences. Renewal clauses (from "renewable for/provided …" to the end of the sentence; "A renewable award for Canadian citizens …" keeps its conditions) and sentences that open as tributes ("This award celebrates …") are ignored. Only requirements gate; preferences are returned for display and materials never appear here. Each requirement gets one of four statuses:

- `confirmed` — the student's own "yes", or (with no stored answer) a real saved profile resolves it;
- `unanswered` — no answer yet, or "I'm not sure";
- `unmet` — the student answered "no";
- `cannot-assess` — a mandatory condition QScout detects but has no question or profile field for (`cannotAssessRules`: secondary school / address on admission, stated career or study plans).

Status rule: `match` only when there is at least one requirement and every one is `confirmed`; any `unmet` (or a failed `initiallyLooksEligible` hard check) → `not-eligible`; otherwise `review`, so a `cannot-assess` requirement always keeps an award in review and out of `findQuickWins`. The model also returns `confirmed`, `assessed` (confirmed + unmet), `total`, and `notAssessed` (`assessed === 0`) for "N of M requirements confirmed" / "Not assessed yet" — never a percentage or anything that reads as a probability of winning. The student's explicit answer always wins over the profile; don't reintroduce a caller-side merge of `catalogueProfileDefaults`.

**Profile presence.** `ScholarshipContext.hasProfile` must be `true` for anything to resolve from the profile — callers set it only when the context was built from a real saved profile (the Supabase row or its `qscout-scholarship-profile` sessionStorage snapshot; see `app/page.tsx`, `app/tracker/page.tsx`, `app/scholarships/page.tsx`, `app/scholarship-check/page.tsx`, the profile-nudges cron). Without it (`emptyContext`, or a spread of it), `catalogueProfileDefaults` returns nothing, `resolveSignal` returns unknown, `deriveStaticAnswers` returns all-`"unsure"`, and `initiallyLooksEligible` never hard-rejects — emptyContext's placeholder values (e.g. `studyStage: "current-undergrad"`) are never read as facts.

The requirement set (`signalRules`) covers program, year, academic standing, impact/involvement, financial need, residency, experience (research/exchange/practicum/travel; essays, portfolios, and compositions are application materials, not experience), identity (Indigenous, Black/racialized, first-generation, disability, and dependant-status eligibility wording), and full-time **enrolment** ("full-time students"; not when "part-time" also appears or the wording is about high school). **Membership** is detected generically by `membershipPattern`: "who are participating members of the Queen's Dance Club", "students who are members of the Solar Team" — anchored to the applicant so donor bios and selection committees don't match, and requiring a capitalized organization name, which the question repeats ("Are you a participating member of the Queen's Dance Club?"). Question ids stay `${award.id}-${signal}`. The `identity` signal resolves only against the student's self-disclosed `eligibilityGroups` — never inferred — and reuses the `eligibilityGroupSignals` category-keyword map that `catalogueRelevance` also uses for scoring, rather than a second duplicated keyword list; keep both call sites in mind when editing that map. Any keyword matched against arbitrary catalogue text (this map included) must be word-boundary-anchored (`\bkeyword\b`), not a plain substring `.includes` — a bare `"black"` matches inside a donor surname like "Blackburn," which previously produced a false "met" identity match on an unrelated award. Self-checked by `scripts/check-eligibility-model.mts` (run with `npx tsx`), whose fixture is the verbatim live Dance Club Award text.

A separate, distinct extraction — `catalogueApplicationChecklist` and its `applicationMaterialRules` list, same file — identifies which application *materials* (transcript, reference letters, personal statement, resume, proof of enrolment, the SOLUS Financial Aid & Awards Profile, nomination, portfolio, a separate application form, interview) a live catalogue award's published text actually mentions, each with a quoted evidence sentence. This is unrelated to the eligibility `signalRules`/`catalogueChecklist` above — one asks "do you meet this condition," the other asks "what do you need to prepare" — and only ever lists a material whose keyword genuinely appears in the award's real text; an award mentioning none of the ten recognized categories gets an honest empty-state message instead of a fabricated default list. Rendered on `/eligibility` (`app/scholarship-check/page.tsx`) for catalogue awards with a `match`/`review` result only. Self-checked by `scripts/check-catalogue-application-checklist.mts` (run with plain `node`, same as its sibling `check-catalogue-*.mts` scripts). Deliberately out of scope for v1: the 11 static scholarships (which already have their own hand-curated, eligibility-phrased `requirements` arrays) and any preview of this checklist on the `/scholarships` catalogue browsing page — `/eligibility` only.

## Profile and persistence

Authentication and durable user profiles use Supabase. The profile currently supports scholarship-specific fields including:

- `study_stage`
- `academic_standing`
- `financial_need`
- `residency`
- `eligibility_groups`
- `funding_amount`
- `deadline_reminders_enabled` (defaults to `true`; a Settings toggle for deadline reminder emails)
- `profile_nudge_emails_enabled` (defaults to `true`; a Settings toggle for the weekly quick-wins nudge email)
- `seen_match_ids` (`text[] not null default '{}'`; not a Settings toggle — the set of `"static:<id>"`/`"catalogue:<id>"` keys that were strong matches when the student last loaded home, written by `saveSeenMatches` (`app/lib/profile.ts`) and diffed by `app/page.tsx` to build the "New since your last visit" block)
- `tour_seen_home`, `tour_seen_scholarships` (both default to `false`; not Settings toggles — each is written by `markTourSeen` (`app/lib/profile.ts`) when the corresponding guided tour closes, so the "seen" state follows the account rather than the browser; see Guided product tour below)

These two tour columns need the same manual Supabase SQL-editor migration as every other `supabase/schema.sql` change in this repo (see Local setup), and — unlike most such migrations — the sequencing matters here: run it *before* the code deploys, not after. If the code ships first, `loadProfile` reads the missing columns back as `undefined`, `app/page.tsx`'s `profile.tourSeenHome ?? false` turns that into `seenOverride={false}`, and `ProductTour` treats `false` as "definitely not seen yet" — forcing the home tour open on every page load (and, since `app/page.tsx` re-runs `loadProfile` on every Supabase auth event including a token refresh, potentially mid-session) until the migration is applied. Not a data-loss or security risk, just an anti-social UX regression worth sequencing correctly.

`seen_match_ids` needs the same manual Supabase SQL-editor migration, but — unlike the tour columns — its un-migrated failure mode is benign and needs no particular sequencing: `loadProfile` reads it back as `undefined`, `newMatchRows` treats `undefined`/empty as "seed silently," so the block simply never appears, and the only other symptom is one console error per home load from the `saveSeenMatches` write failing. No wrong data is shown either way.

**Removed:** `application_effort` (and its onboarding/settings question, `ScholarshipContext.applicationEffort`, its two scoring rules in `catalogueRelevance`, and its entry in the chat assistant's safe-profile whitelist) was removed by request — the question added onboarding friction without meaningfully narrowing matches. `supabase/schema.sql` no longer adds this column for fresh projects, but an already-deployed project's `profiles` table still has it with real student answers in it; nothing in the app reads or writes it anymore, so it's a harmless unused column unless you also want to drop it by hand.

Run the relevant statements in `supabase/schema.sql` when connecting an older Supabase project that does not yet have these columns. `app/lib/profile.ts`'s upsert falls back to a legacy-column-only save when Supabase reports a missing column — check for both Postgres's native `42703` and PostgREST's `PGRST204` (the actual code Supabase's REST API returns for this case; a fallback that only checks `42703` will miss it in production).

`app/lib/profile.ts` performs a full upsert and includes a fallback for older database schemas. Keep that compatibility path until all active environments have migrated.

The chat assistant (`app/lib/chat.ts`) only ever sends a deliberately narrow subset of this profile to Gemini — `name`, `program`, `year`, `studyStage`, `academicStanding`, `fundingAmount`, `opportunityTypes`, `interests`, `skills`. `financialNeed`, `residency`, and `eligibilityGroups` are never sent, enforced by an explicit field whitelist (not `Object.entries`) so a caller can't accidentally leak them by passing the full profile object. `scripts/check-chat-prompt.mts` asserts this holds even when a caller tries to smuggle the excluded fields in directly. If a future change needs to send more profile data to Gemini, update that whitelist and its self-check together — don't add a field to `StudentProfile` and assume it's automatically excluded.

Saved awards carry a device-local application checklist (`app/components/ApplicationProgress.tsx`, shown on Saved-tab cards and `/tracker` rows). Tasks come from `applicationTasks` in `app/lib/tracker.ts`: one per published document from `howToApply(award).documents`, then "Submit your application" (or "Confirm your nomination with your faculty"); automatic awards have only a pre-completed "Nothing to submit" task; unknown-type awards end with "Check the official page". Ticks live under `qscout-application-checklist` (`{ "<kind>:<id>": taskIds[] }`), registered in `LOCAL_SCHOLARSHIP_DATA_KEYS`. The tracker stage (`application_status`) stays authoritative: a Submitted/Result stage counts the submit task as done, but ticking it never changes the stage (a hint links to `/tracker`). A Closed deadline with nothing submitted shows "Missed" instead of a next task. Self-checked in `scripts/check-tracker.mts`.

Individual scholarship answers are currently saved on the user's device. When changing their storage format:

- namespace values by scholarship identifier;
- do not count placeholder values as answered;
- preserve backward compatibility or migrate existing values;
- avoid storing more sensitive information than the matcher needs; and
- clearly distinguish an unanswered value from “I'm not sure.”

The two current device-local answer stores are `qscout-scholarship-specific-answers` (the 11 static scholarships' own questions, kept in both `sessionStorage` and `localStorage`) and `qscout-scholarship-catalogue-answers` (live catalogue awards' generated questions, `localStorage` only). An older key, `qscout-scholarship-answers`, is dead — nothing writes to it anymore; do not reintroduce a read path that depends on it. `app/scholarships/page.tsx`'s `deriveStaticAnswers(context)` computes auto-fill defaults for the 11 static scholarships directly from the live profile (`ScholarshipContext`) on every profile change, merged under a `manualStaticAnswersRef` snapshot so a manually-answered question is never silently overwritten by a recomputed default. Don't merge auto-fill defaults into `answers` state without that kind of override-priority guard — a stale first-render default (e.g. `emptyContext`'s `studyStage: "current-undergrad"`) can otherwise get permanently locked in before the real profile finishes loading.

These stores are keyed per browser, not per account, so they need an ownership guard. `app/lib/profile.ts`'s `claimLocalScholarshipData(userId)` (called from `app/page.tsx` as soon as a session is known, before any answers are read) records the owning account in `qscout-local-data-owner` and clears the stores when a different account signs in; data with no owner yet is adopted rather than wiped, so existing students keep their answers. `AuthScreen.tsx`'s sign-up path also clears them outright. Without this, a new account on a shared browser inherited the previous account's answers (a stale identity "yes" made the Ontario Indigenous Student Bursary a strong match for an account with no identity groups). Self-checked by `scripts/check-local-data-owner.mts` (run with `npx tsx`). Any new device-local answer key must be added to `LOCAL_SCHOLARSHIP_DATA_KEYS` so this guard and Settings sign-out cover it.

## Authentication

Sign-up confirmation is a 6-digit code, not Supabase's default magic-link email. After `supabase.auth.signUp()`, `AuthScreen.tsx` shows a code-entry screen and calls `supabase.auth.verifyOtp({ email, token, type: "signup" })`; `supabase.auth.resend({ type: "signup", email })` issues a new code. This is Supabase's own built-in OTP support (no custom code storage, expiry, or rate-limiting logic in this app) — the length is set by the Supabase project's own OTP-length configuration, not by app code; `AuthScreen.tsx`'s input `maxLength`/validation must always match whatever that dashboard setting is currently set to, or verification will silently never succeed (the input can't produce enough digits, or strips valid ones). This project's OTP length was originally 8 digits, then dropped to 6 specifically to stop iOS Mail (and similar clients) from auto-linking the code as a phone number — see the accepted-limitation note near the bottom of this file for why the 8-digit code kept getting linkified despite HTML-level mitigation attempts. If `verifyOtp` calls start failing after a Supabase project change, check the dashboard's OTP-length setting first before assuming a code bug. Once verified, `verifyOtp` establishes a session and the existing `onAuthStateChange` listener in `app/page.tsx` picks it up the same way `signInWithPassword` already does — no manual navigation needed.

**Supabase auth email templates do not support Go template control-flow syntax** (`range`, `printf`, etc.) — only plain `{{ .Field }}` substitution. This was root-caused live: an attempt to defeat the phone-number auto-linking below by splitting the OTP code into per-character `{{ range $i, $c := .Token }}...{{ printf "%c" $c }}...{{ end }}` spans compiled and saved fine in the dashboard, but made GoTrue fail to *execute* the template on every subsequent signup (confirmed via Supabase's Auth logs: `templates/confirmation:<line>:<col>: executing ...`) — since GoTrue renders the confirmation email synchronously as part of `/auth/v1/signup`, this took down signups entirely, project-wide, for every email address, with no corresponding Resend log entry (the request never got that far). Keep `docs/email-templates/confirm-signup.html` to plain field substitution and static HTML/CSS only; do not reintroduce template loops or function calls there.

The confirmation email itself is sent through Supabase's Custom SMTP setting (Resend, `qscout@sponch.dev`), with the "Confirm signup" template in the Supabase dashboard rewritten to show `{{ .Token }}` instead of the default link. That template lives in Supabase's dashboard, not in this repo.

Sign-in (`signInWithPassword`) and the existing-account/enumeration-prevention handling are unchanged from a standard Supabase password flow. **Accepted vendor risk, not planned for a fix:** Supabase does not document a dedicated brute-force rate limit for `signInWithPassword` the way it does for OTP verification (360/hour per IP) — sign-in brute-force protection rests on whatever undocumented internal abuse detection Supabase applies, not a stated, verifiable limit. Given a correct password is still required per attempt (no lockout bypass, no data exposure beyond a normal auth failure), this is judged low-severity enough to accept rather than build bespoke protection for.

**Password recovery.** The sign-in form has a "Forgot password?" button that switches `AuthScreen` to a `forgot` step (also reachable as `/?auth=forgot`, which `/reset-password`'s "get a new link" button uses). It POSTs the email to `/api/auth/send-reset`, which follows the same throttle-then-send rule as `send-otp` (below) and never reveals whether the account exists — Supabase errors from `resetPasswordForEmail` are logged server-side, not returned. The server client uses Supabase's default **implicit** flow on purpose: PKCE would leave the code verifier in that short-lived server client, so the browser opening the link could never exchange it. The link therefore lands on `/reset-password` with `#access_token=…&type=recovery`; the browser client (`getSupabaseClient()`, `detectSessionInUrl` on by default) turns that into a session and fires `PASSWORD_RECOVERY`. The page captures the URL's query and hash at module load (before the client clears the hash), shows the form only when a session exists **and** the link was a recovery link (`type=recovery` or the `PASSWORD_RECOVERY` event) — a merely signed-in visitor gets the "expired or invalid" state — and treats `error`/`error_code` params (e.g. `otp_expired`) as expired. The new password must be at least 6 characters (same as sign-up) and match the confirm field; `supabase.auth.updateUser({ password })` saves it, and success also revokes the account's other sessions (`signOut({ scope: "others" })`, best-effort) and links to `/`, where the already-established session continues into home/onboarding as normal. `app/page.tsx` never runs on `/reset-password`, so its auth listener can't bounce a recovering student into onboarding first. Accepted: a student who opens the link but abandons the form is still signed in by the recovery session (standard Supabase behaviour).

**Manual Supabase steps for password recovery (dashboard, not code):** (1) Authentication → URL Configuration → Redirect URLs: add `http://localhost:3000/reset-password` and `https://qscout.vercel.app/reset-password` — a `redirectTo` that isn't allow-listed silently falls back to the Site URL (`/`), where the recovery session would just sign the student in without ever asking for a new password. (2) Authentication → Email Templates → Reset password: review the copy/branding; it must keep `{{ .ConfirmationURL }}` (plain field substitution only — see the Go-template note above). (3) Vercel: set `SITE_URL=https://qscout.vercel.app` for Production (see Local setup) so the reset link's `redirectTo` is the allow-listed domain, not a per-deployment URL. (4) Custom SMTP (Resend) is already configured for the sign-up code, and reset emails go through the same sender; nothing extra to set up there.

`AuthScreen.tsx` never calls `signUp()`/`resend()` from the browser. Both go through `POST /api/auth/send-otp`, which checks two independent counters via the `check_auth_throttle` Postgres RPC (`app/lib/auth-throttle.ts`, `supabase/schema.sql`) — one keyed by the normalized email (`OTP_EMAIL_LIMIT`, currently 5/hour), one by the caller's IP (`OTP_IP_LIMIT`, currently 20/hour), both must pass — and then performs the Supabase call itself. This exists because Supabase's own built-in email-send cap (2/hour with its default mailer) does not apply here: QScout uses Custom SMTP (Resend), which bypasses that cap, leaving only Supabase's ~60-second per-identifier cooldown between individual `signUp`/`resend` calls to the same email — enough to permit a slow but sustained mail-bombing loop against one inbox without this additional app-level cap. The check fails open (allows the request) if the Supabase admin client isn't configured or the RPC call errors, since a hiccup in it should never block a legitimate signup.

**The send must stay on the server.** An earlier design split these: a public, check-only `/api/auth/check-otp-throttle` route incremented the counters, and the browser then called `signUp()`/`resend()` itself. Because the counter went up whether or not any mail was sent, anyone could POST that endpoint five times with an arbitrary address and lock it out of signing up for an hour — a free, unauthenticated, repeatable denial of service against any email, needing only one IP (five calls sits well under the 20/hour IP cap). Pairing the counter with the send closes it: budget can only be spent by actually mailing the address, which is exactly what the cap is there to bound. `scripts/check-auth-throttle.mts` statically asserts the route consumes the throttle before sending and that no other file requests a code straight from the browser; don't reintroduce a client-side `signUp`/`resend` or a check-only endpoint. Two accepted residuals: a Supabase error after the counter increments (e.g. an email that already has an account) still costs budget, which only affects addresses that don't need signup codes anyway; and because every send now leaves one server IP, Supabase's own per-IP signup limit applies app-wide rather than per student — the per-IP cap bounds any single caller, and Supabase's built-in CAPTCHA is the upgrade path if a distributed attacker ever makes that real. A third, for `/api/auth/send-reset`: the response body is identical for existing and unknown emails, but Supabase's `/recover` endpoint does more work (and sends mail) for a real account, so response *timing* can still hint whether an account exists — an inherent side channel of the upstream call, accepted rather than padded, since the throttle bounds how many probes one caller gets.

**Requires a manual Supabase migration:** the `auth_throttle` table and `check_auth_throttle` function in `supabase/schema.sql` must be run against the live Supabase project's SQL editor before this actually takes effect — same manual-application pattern as every other `supabase/schema.sql` change in this repo (see Local setup). Until that migration is run, the RPC call fails with a "function not found" error, which the fail-open behavior above turns into a no-op (logged, not blocking) — so forgetting to run it degrades safely to "no throttling" rather than breaking signup.

`AuthScreen.tsx`'s sign-up handler calls `supabase.auth.signOut()` immediately before `signUp()`. This closes a real bug: `app/page.tsx`'s auth check runs independently of `AuthScreen`'s own flow, so a leftover session already in the browser (a previous account, an interrupted sign-up earlier in the same session) could satisfy that check and land the user on onboarding/dashboard for that unrelated, already-authenticated identity — before they had entered a code for the *new* account at all. Confirmed via testing: an incognito window (guaranteed no leftover session) correctly held at the code-entry screen until verified even before this fix, which is what isolated the bug to session leakage rather than Supabase's own email-confirmation requirement being off.

**Known, accepted UX gap, not planned for a fix:** if a signed-in user's account is deleted directly in the Supabase dashboard while they still have an open tab, the app doesn't detect this in real time — it keeps trusting the in-memory session, the profile lookup returns nothing (the `profiles` row cascade-deletes with `auth.users`), and the app shows Onboarding (indistinguishable, from the client's perspective, from a legitimate brand-new signup) until the next full page reload, at which point re-validating the session against Supabase correctly sends them to sign-in. No data corruption results (an onboarding submission in that state would hit a foreign-key violation and fail cleanly). This only matters if an admin deletes an *active* user's account mid-session, which isn't an expected production flow — deliberately left as-is rather than adding real-time session re-validation for it.

Signed-out visitors to `/` see `ScholarshipTeaser` before `AuthScreen` — a swipeable preview of real scholarship titles/blurbs/values (mixed from the static list and the live `/api/scholarships` catalogue, randomly sampled per page load) with no personalization or eligibility claims. It always shows, even for a returning user who just signed out, but keeps an always-visible "Sign in" link so that never adds real friction. Its two buttons just set which mode `AuthScreen` opens in (`initialMode` prop) — no new route, no `localStorage` "seen" flag.

## Signed-out experience

- `ScholarshipTeaser` cards (`app/lib/teaser-cards.ts`) lead with who qualifies, published value (static value phrase, or `awardFacts(...).amountLabel`: `$X` only when exactly one figure is published, a published range verbatim, else "See published amount"), deadline label and application type (both from `award-facts` / `application-guide`, never re-derived); remaining catalogue text (donor history) sits in a native `<details>` "About this award". The teaser and `AuthScreen` both link to `/scholarships` ("Browse scholarships without an account").
- Guest `/scholarships` (no real profile, `context.hasProfile` false): the effective view falls back to All routes, the Recommended/Strong matches/Needs review tabs and the strong/review counts are hidden (never "0 strong matches"), and a notice invites a free profile. The derived `view` comes from the `chosenView` state, so it switches back once a profile loads.
- Destination preservation: `app/lib/post-auth.ts` parses `/?next=<same-origin path>&save=<static|catalogue>:<id>` (`safeNext` rejects `//`, backslashes, absolute URLs, `javascript:`). Saving while signed out links to `saveSignInHref`; `app/page.tsx` opens sign-in, and once signed in with a saved profile (including after onboarding) it performs `saveAward`, then `router.replace(next)`. Lost on a full reload mid-sign-up. Self-checked by `scripts/check-post-auth.mts` (`npx tsx`).
- Storage copy (on `/eligibility` and `/settings`): profile (`profiles`) and saved awards (`saved_scholarships`) sync to the account; eligibility answers are device-local.

## Onboarding

The current onboarding is scholarship-focused and has five stages:

1. Name, Queen's program, and year.
2. Study stage and academic standing.
3. Financial need and residency.
4. Optional eligibility groups (multi-select — students may select more than one; both onboarding and Settings use a shared toggle-membership pattern, not single-select replacement).
5. Scholarship preferences and preferred funding amount.

Do not restore broad career interests or general skills questions. Every onboarding field should improve scholarship filtering, ranking, or eligibility checking. Settings should mirror these answers so students can update them later.

Visually, onboarding follows a resumax.ai-inspired layout (`app/components/Onboarding.tsx`, `app/components/Onboarding.module.css`): a full-width top bar (back arrow + logo + continuous fill progress bar + `STEP N/5` counter) instead of a dot-segment indicator, and full-width single/multi-select row buttons with a right-aligned checkmark instead of most `<select>` dropdowns — `program` stays a native `<select>` (too many options for rows) and `name` stays a text input. The `SingleSelectRows` helper in `Onboarding.tsx` renders the single-select fields (year, study stage, academic standing, financial need, residency, funding amount); the two multi-select fields (eligibility groups, funding routes) keep their own toggle-based rendering but share the same `.rowList`/`.row` CSS. The page itself has no bounding card — `.page`'s background (the same near-opaque `--qc-78` tone the previous card used) now covers the full viewport, and the question content sits in a borderless, centered `.content` column directly on that background plus the animated `grainient`; this was a deliberate choice over matching resumax's flat black canvas, since `--qc-78` is already near-opaque in both themes and a truly transparent scrim would fail contrast against the grainient's blob colors, which are the full saturated Queen's tricolor in light mode.

## Scholarship workspace behavior

The catalogue currently provides:

- live awards parsed from the published Queen's catalogue;
- static featured funding routes where useful;
- search across scholarship names and available descriptions;
- Recommended, All routes, Strong matches, Needs review, and Saved filters;
- a Saved tab sorted by best-effort deadline, then match status;
- an "Add to calendar" action on each saved award's card (Saved tab only), downloading a single `.ics` file for the award's resolved deadline as an all-day event — shown only while `awardFacts(...).deadline` is Open with a date (parsed published text, or the General Bursary's hand-verified dates, exported with `verified` provenance), never for a deadline mention QScout couldn't confidently parse. The "one reminder email ~7 days before" line appears only on catalogue awards, since the reminder cron only reads catalogue `details`; static awards say "Save to get a calendar file";
- a Sort control (Best match / Closest deadline: Open by date, then Date unconfirmed, then Closed) (guests see "A to Z" instead of "Best match"). There are deliberately **no** application-type or amount filters: they were removed after checking the live data (82 of 210 awards don't say how to apply, and 204 of 210 publish no amount), so both filters mostly sorted on "unknown". Each card still shows its own How to apply type and published value. The rail shows "Catalogue fetched <date>" while each card shows its own provenance;
- eight scholarships per page (`pageSize` in `app/scholarships/page.tsx`);
- a three-column desktop grid with responsive smaller layouts;
- strong matches sorted before review items;
- requirements collapsed by default; and
- links from review cards to `/eligibility`.

Mobile (<=640px): the five view tabs wrap as 44px-tall chips (never a hidden horizontal scroller) and sit directly under search, above the sort select; tour attributes (`tabs`, `search`, `card`) stay on the same elements. Touch targets are >=44px, body text >=15px, card summaries stay clamped to 3 lines with Requirements revealing the rest, selects set `color-scheme` and explicit option colours for both themes, and the page bottom padding plus safe-area offsets on the chat launcher and theme toggle keep them from covering the last card's actions. The offsets only take effect because `app/layout.tsx` exports `viewport = { viewportFit: "cover" }`; any new fixed/sticky bottom element must add `env(safe-area-inset-bottom)` too.

Keep cards visually aligned within a row. Expanding requirements must not make every card expanded by default. Eligibility questions should remain on the `/eligibility` route rather than opening a separate browser window.

## Eligibility behavior

The eligibility screen must:

- begin with unanswered placeholders for questions the user has not answered;
- display an `answered/total` progress tracker;
- save answers as they change;
- validate all required answers when “Check eligibility” is pressed;
- add a light red border to unanswered required questions;
- show a result only after all required questions are answered;
- distinguish likely eligible, needs review, and likely ineligible outcomes; and
- remind the user that the official scholarship rules govern the final decision.

Never treat a preselected visual option as a user answer. Placeholder and default values must use an empty sentinel value.

**Grouped requirements (catalogue awards).** `/eligibility` lists the model's mandatory requirements (`catalogueEligibility`) under four headings: "Confirmed", "Still needed" (its question select sits here), "Not met", and "QScout can't check this". Each shows a short excerpt (about one clause, at most 140 characters) of the published sentence, with a native "Show published wording" `<details>` for the full sentence when it was cut; a sentence shared by several requirements is shown once. Selection preferences appear only under a "How recipients are chosen" note and never count as requirements. On `/scholarships`, a catalogue card shows "N of M requirements confirmed" (M = all mandatory requirements) or "Not assessed yet" when none has a definite answer — never a percentage or "confidence". Nothing resolves from the profile until a real saved profile has loaded (`context.hasProfile`), so a signed-out visitor never sees "answered from your profile", for static or catalogue awards.

**Resolved (profile-known) questions.** A question QScout can already answer confidently from the student's saved profile is **not rendered at all** on `/eligibility`, for both static and catalogue awards — onboarding and Settings own those answers, and re-asking them here felt repetitive and risked losing students partway through. Instead, a single line below the remaining questions discloses how many were answered from the profile and links to Settings; there is no per-question read-only row and no "Edit" affordance (an earlier version had both — do not reintroduce them without an explicit request). The progress counter and the "Check eligibility" validation both count only the *unresolved* questions.

When every one of an award's questions resolves from the profile, the result is revealed immediately — no "Check eligibility" button is rendered, and the status band plus the result block show the verdict (green when the merged answers evaluate to a match). This auto-reveal is deliberately gated on the award having at least one question: a catalogue award's question list is empty when it failed an earlier hard condition (`initiallyLooksEligible`), when its only mandatory conditions are ones QScout can't assess (no question exists for them), or when its published conditions are all selection preferences — auto-revealing a match in any of those cases would be a false positive, and `catalogueEligibility` keeps them in review (or not-eligible).

The exact "resolved" contract:

- A question counts as resolved only when a freshly recomputed profile-only default (ignoring anything the student has typed) is a definite, valid value — never `"unsure"`, never absent, and never a value outside that specific question's own option list — **and** the question's current stored value equals that fresh default. This makes it self-correcting: the moment a student picks something different, it silently stops being "resolved" on every future load, with no separate "manually touched" flag needed.
- Static awards: `deriveStaticAnswers` (exported from `app/lib/scholarships-data.ts`, moved there from a page-local helper in `app/scholarships/page.tsx` so both pages share one source of truth) returns a *complete* map with `"unsure"` filler for anything it can't determine — that shape is correct for its original consumer (`/scholarships`, which needs every field to score an award), but wrong as a definition of "what the profile actually knows." `/eligibility` (`app/scholarship-check/page.tsx`) filters that raw output down before treating anything as resolved, dropping `"unsure"`/falsy values and cross-checking each value against that specific question's own valid `options` (a real, not hypothetical, need — e.g. a profile `residency` of `"protected"` isn't a valid option on the `general-bursary` question, so it must never resolve there).
- Catalogue awards: `catalogueProfileDefaults` (`app/lib/catalogue-matching.ts`) mirrors `catalogueChecklist`'s existing per-signal resolver, calling it with no student answer (`resolveSignal(signal, context, undefined, evidence, text)`) to get "what the profile alone says" — a `"met"` result becomes a resolved `"yes"`; `"flagged"`/`"unknown"` never resolve. Profile answers confirm only on positive evidence: `program` needs the student's own program keywords in the requirement sentence, `year` an explicit agreeing year phrase ("in second year", "entering the third year"), and `academic` is never confirmed when the sentence states a threshold (a number, %, "GPA of", "top N%", "minimum", "average of") and otherwise only by standing `strong` — anything else stays unanswered for the student. The `impact`/`experience`/`enrolment`/`membership` signals can never resolve this way, correctly, since no profile field covers them. Nothing resolves at all unless `context.hasProfile` is true (see Matching model).
- `/eligibility`'s `answers` state is split into `manualAnswers` (raw state, seeded from `localStorage`/`sessionStorage`, the only thing ever written back to storage) and a derived `answers` memo merging `profileDefaults` under `manualAnswers`. This split exists because an earlier version of this feature merged profile defaults directly into the persisted answer object — meaning one visit to `/eligibility` would silently and permanently write computed filler values into the same storage key `/scholarships`' own `manualStaticAnswersRef` treats as authoritative student input, so a later Settings change could never override the stale default. Keep this split if touching either page's answer-persistence logic; do not let a resolved/computed default reach the manual-answer store directly.
- `/eligibility`'s profile-loading effect must run for both `static` and `catalogue` award kinds. It was previously gated `if (kind !== "catalogue") return`, so a static award's page never loaded the real profile at all and silently fell back to `emptyContext` (which hardcodes `studyStage: "current-undergrad"`) — meaning every static award showed a fabricated profile's answers labelled "From your profile." Only the catalogue-only `fetch("/api/scholarships")` call should be conditional; the session-storage snapshot and `supabase.auth.getUser()` calls below it must run unconditionally.
- Self-checked by `scripts/check-eligibility-defaults.mts` (run with `npx tsx` — same reason as its sibling scripts, it resolves an extensionless import chain plain `node` can't follow).

## Guided product tour

`app/components/ProductTour.tsx` is a hand-rolled, reusable spotlight overlay (dimmed scrim + cutout around the current target + positioned tooltip card, no new dependency) mounted once on the home page and once on `/scholarships`, each with its own step content and `localStorage` "seen" key so the two tours are fully independent:

- Home page (`app/page.tsx`): `HOME_TOUR_STEPS`, key `qscout-tour-seen-home` — nav, the footer profile strip, the "View my scholarships" link in the tally, the `today-list` blocks region, the chat launcher. Step 4 targets the wrapper around the action blocks rather than any individual block on purpose: every block is conditional (and two of them need the catalogue fetch), so a step aimed at one would silently vanish for a student who has none.
- `/scholarships` (`app/scholarships/page.tsx`): `SCHOLARSHIPS_TOUR_STEPS`, key `qscout-tour-seen-scholarships` — the summary stat row, the filter tabs, the search bar, and the first rendered scholarship card (tagged via a threaded `isFirstCard` prop on `ScholarshipCard`/`CatalogueCard`, computed against the already-paginated/visible slice, not the full catalogue).

**The targeting contract:** each step's `target` string must have exactly one matching `data-tour-step="<target>"` attribute somewhere in the DOM while that step is reachable. If a future change removes or renames one of the tagged elements above without updating the corresponding step (or vice versa), the tour doesn't error — it silently retries a few times then skips or ends early, per the retry/skip logic in `ProductTour.tsx`. There's no automated check for this drift (see Known limitations); double-check tagged elements by hand when touching any file listed above.

For a signed-in user, each tour's "seen" flag is account-scoped rather than browser-scoped: it lives on the `profiles` row (`tour_seen_home`/`tour_seen_scholarships`, surfaced as `StudentProfile.tourSeenHome`/`tourSeenScholarships` and written by `app/lib/profile.ts`'s `markTourSeen`), so it follows the account across browsers and devices and correctly stays unseen for a brand-new account created in a browser where an old, already-toured account was previously signed in. `app/page.tsx` passes the home tour's real state as `ProductTour`'s `seenOverride` prop and calls `markTourSeen(user.id, "home")` from `onSeenChange`; `app/scholarships/page.tsx` does the equivalent for the scholarships tour, gated behind its own `tourReady` check since that page is reachable while signed out. For a signed-out visitor to `/scholarships` — the only tour reachable without an account — there's no account to tie state to, so `seenOverride` stays `undefined` and the tour falls back to its original browser-`localStorage`-only "seen" key, same as before this account-scoping was added. Each tour is always replayable via an always-visible "Show me around" trigger regardless of the seen-flag. Auto-start can be suppressed per-mount via an `autoStart` prop (defaults to `true`) — `/scholarships` passes `autoStart={false}` when the URL has a `?highlight=` param, since that's the chat assistant's own deep-link flow (scroll-to-and-glow a specific award) and the two auto-starting overlays would otherwise fight each other. The tour continuously re-measures its target's position via a `requestAnimationFrame` loop while a step is on screen (not just on resize/scroll) — necessary because content elsewhere on the page (e.g. the async quick-wins banner on `/scholarships`) can shift a target's position with no resize or scroll event to catch it.

**Not yet done:** the plan's full manual-verification checklist (auto-start behavior, keyboard nav, reduced-motion, the `?highlight=` interaction specifically, and signed-out access on `/scholarships`) has not been run against the live deployed site with a real `@queensu.ca` account — see the design docs (`docs/superpowers/specs/2026-08-26-product-tour-design.md`, `docs/superpowers/specs/2026-08-26-scholarships-tour-design.md`) and their plans for the full checklists.

## Chat assistant

A floating, signed-in-and-onboarded-only chat assistant (`app/components/ChatAssistant.tsx`, mounted globally in `app/layout.tsx` alongside `ThemeToggle`) answers free-text scholarship questions grounded in the full live catalogue plus the static featured awards, using Google Gemini's free tier. It renders nothing until both `userId` and a saved `profile` exist (`if (!userId || !profile) return null;`) — that's the entire access-control mechanism. The profile check matters as much as the userId check: without it, the launcher briefly appeared during onboarding (a signed-in user who hasn't saved a profile yet), before there was anything meaningful to chat about.

Grounding design, all enforced in the system prompt built by `app/lib/chat.ts`'s `buildSystemPrompt`:

- The entire catalogue (~22,000 tokens as of this writing) is included directly in every request's context — no vector search or retrieval pipeline. Confirm this still fits comfortably in the target model's context window before adding more sources to the catalogue.
- Explicit instruction to only answer from the provided text and never invent a deadline, dollar amount, GPA threshold, or eligibility rule — the same accuracy principle the rest of the app already follows, extended to this surface.
- Award citations are markdown links in the exact form `[Award Title](qscoutUrl)` — the award's in-app QScout page URL (`/scholarships?highlight=<id>&highlightKind=<static|catalogue>`), built server-side in `app/api/chat/route.ts` and passed to `buildSystemPrompt`. The real Queen's `sourceUrl` is still included in the prompt alongside it for the model's own grounding, but the prompt explicitly instructs the model to link only to the QScout page URL, never the source URL. The assistant is also told not to use any other markdown formatting (bold, headings, bullets), since the UI's `renderMessageText` only parses that one link pattern and left other markdown as literal `**`/`#`/`*` characters when tried.
- Replies are capped with Gemini's `generationConfig.maxOutputTokens` and told to be concise — both matter for a free-tier quota, not just UX. If the target Gemini model is a "thinking" model, also set `thinkingConfig: { thinkingBudget: 0 }`, or internal reasoning can consume most of the token budget and truncate the visible reply mid-sentence well under the cap.
- Greeting-only messages get a short greeting back (using the student's name if known) instead of an immediate scholarship dump; off-topic questions get a short decline instead of an attempted answer. The greeting is time-of-day-aware: `currentTimeOfDayForGreeting()` in `app/lib/chat.ts` computes the actual current Eastern Time bucket (morning/afternoon/evening/late night) server-side and hands it to the model as an instruction, rather than letting the model guess from a raw timestamp — guessing is what caused the original bug (a "good morning" reply sent at 5:38 PM).
- One narrow exception to the topic restriction: a question about who built or owns QScout gets a one-sentence answer naming Henrique with a markdown link to his LinkedIn, in the exact format asserted by `scripts/check-chat-prompt.mts`. Don't broaden this into a general "answer questions about the developer" allowance — it's scoped to that one question.
- Static "featured" awards (`app/lib/scholarships-data.ts`) mostly have no individual official URL and are mapped into the grounding data reusing the shared Queen's financial-aid overview URL — except the 5 non-Queen's awards added later (Ontario Indigenous Student Bursary, Ontario First Generation Bursary, Bill 7 Award, TELUS Student Bursaries, Canadian Nurses Foundation Bursaries), which carry their own real `sourceUrl`/`sourceLabel` fields pointing at their actual official pages, not Queen's.

No streaming, no persisted chat history (conversation lives in React state only, lost on refresh), and no app-level rate limiting beyond Gemini's own free-tier error responses — all explicit scope decisions for this feature, not gaps to silently "complete" later without discussing the tradeoff first.

## Visual design

Primary brand palette:

- Blue: `#11335D`
- Yellow: `#EEBD31`
- Red: `#9D1939`

The home page, `/scholarships` and `/settings` all share the same animated `grainient` wash (a global class in `app/globals.css`, rendered as `<div className="grainient" aria-hidden><i /><i /><i /><i /></div>`, fixed at `z-index:-2`) so the signed-in surfaces read as one product; it is theme-reactive, so text over it uses the normal `--qc-2`/`--qc-89` pair rather than a theme-independent light ink. Eligibility uses an Aurora background (`AuroraBackground.tsx`) colored with the exact three brand hexes above (`#EEBD31`, `#9D1939`, `#11335D`), fixed rather than theme-reactive — same as the other shader backgrounds, it doesn't change between light and dark mode. Preserve text contrast, readable card surfaces, and reduced-motion/accessibility behavior when changing animation.

Use the current QScout logo at `public/qscout-logo.png` for in-app branding (nav, cards) — it's a wide wordmark, too wide to work as a favicon. The browser-tab favicon is the separate square `public/qscout-icon.png` (a "qs" monogram with rounded corners baked into the PNG), set via `app/layout.tsx`'s metadata. Avoid Queen's trademarks or language that suggests official affiliation.

Current interface conventions:

- serif display headings paired with a clean sans-serif interface font;
- warm off-white cards over saturated animated backgrounds;
- rounded cards, pills, and controls;
- purple/indigo interaction accents for matcher actions;
- green for confirmed positive matches;
- amber for review states; and
- red only for errors, missing answers, or likely ineligibility inside the content UI.

## Coding conventions

- Use TypeScript and keep domain types explicit.
- Use client components only when browser APIs, hooks, local storage, or interactive state require them.
- Keep shared scholarship option lists in `app/lib/scholarship-profile.ts` instead of duplicating them.
- Reuse profile-loading and persistence helpers from `app/lib/profile.ts`.
- Prefer deterministic, inspectable matching rules over opaque scoring.
- Keep source parsing on the server.
- Sanitize and normalize text extracted from remote HTML.
- Maintain responsive layouts and keyboard-accessible controls.
- Use semantic buttons, links, labels, and headings.
- Avoid new dependencies unless they materially simplify the product.
- Do not commit generated build output, credentials, or user data.
- Preserve unrelated user changes in a dirty worktree.

## Verification before handing off a change

Run:

```bash
npm run build
npm run lint
git diff --check
```

For UI or matching changes, also manually verify the relevant flows:

1. Sign up or sign in.
2. Complete onboarding with a fresh account or cleared local profile state.
3. Edit the same answers in `/settings` and save.
4. Open `/scholarships` and test search, filters, ordering, and pagination.
5. Confirm eight awards appear per page when enough results exist.
6. Open a Needs review award through `/eligibility`.
7. Confirm progress begins at zero for unanswered questions.
8. Press “Check eligibility” with missing answers and verify red validation borders.
9. Answer all questions and verify the resulting eligibility state.
10. Confirm official links open the intended Queen's source.
11. Check desktop and mobile layouts.
12. For auth changes: sign up with a fresh account, confirm the 6-digit code screen appears (not a "check your inbox, click the link" message), and confirm both a wrong code and a resend actually work.
13. For chat assistant changes: confirm the launcher is invisible when signed out, ask something with a real catalogue answer and confirm it cites a working link, and check the browser's network tab to confirm the request body never contains `financialNeed`, `residency`, `eligibilityGroups`, or any field not explicitly on the safe-profile whitelist.
14. For scholarship-catalogue-scraping changes: trigger `GET /api/cron/scrape-scholarships` manually with the correct `CRON_SECRET` header and confirm the `scholarships` table updates; confirm `/scholarships` still renders correctly; force one source to fail (see Task 4's verification steps in `docs/superpowers/plans/2026-08-18-scholarship-catalogue-persistence.md`) and confirm that source's existing rows stay active while the others update normally.
15. For match-score/checklist changes: open a catalogue award whose card shows an "unknown" (?) checklist item, open its eligibility check, answer that specific question, return to `/scholarships`, and confirm the checklist item now shows met/flagged and the "N of M requirements confirmed" line updated.
16. For chat-link changes: ask the chat assistant about a specific award, click the resulting link, and confirm it navigates in the same tab to `/scholarships`, switches to "All routes," and the correct card scrolls into view with a fading glow — for both a catalogue-sourced award and one of the 11 static scholarships.
17. For changes to `supabase/schema.sql`, RLS policies, or an API route's auth check: run `node scripts/check-schema-rls-coverage.mts` and `npx tsx scripts/check-api-route-auth-guards.mts`. Both are offline regression checks (see "Known limitations" for what they do and don't cover) — they don't replace re-running the live verification (unauthenticated requests, forged tokens, and ideally a real cross-account test with disposable accounts) against the actual deployed Supabase project before considering an auth-related change done.
18. For changes to `app/lib/teaser-cards.ts`: run `npx tsx scripts/check-teaser-cards.mts`.
19. For changes to `app/lib/auth-throttle.ts`, `/api/auth/send-otp`, `/api/auth/send-reset`, or the limits/window: run `npx tsx scripts/check-auth-throttle.mts`, and manually sign up with a fresh address to confirm a code still arrives and "Resend code" still works — the committed script asserts the throttle/send pairing statically but never sends real mail. For changes to the `check_auth_throttle` RPC or `auth_throttle` table itself, also run `node scripts/check-schema-rls-coverage.mts` and manually re-apply the migration to a live Supabase project to confirm the SQL still runs and the throttle actually rejects a request past the limit — neither committed script executes SQL against a live database. For password-recovery changes (`/api/auth/send-reset`, `/reset-password`, the "Forgot password?" step): run `npx tsx scripts/check-auth-throttle.mts`, then by hand request a reset for a real account, open the email link and confirm the form appears, a mismatched confirm and a too-short password are rejected, success signs you in and "Continue to QScout" lands on home; reopen the same (now used) link and confirm the "expired" state, and confirm a reset request for an address with no account shows the same message as one that has an account.
20. For changes to the application materials checklist (`applicationMaterialRules`/`catalogueApplicationChecklist` in `app/lib/catalogue-matching.ts`): run `node scripts/check-catalogue-application-checklist.mts`.
21. For changes to `app/lib/ics.ts`: run `node scripts/check-ics.mts`. For changes to the "Add to calendar" button itself, manually download a file from a saved award with a real deadline and open it in a text editor to confirm the `DTSTART`/`DTEND`/`SUMMARY`/`DESCRIPTION` fields are still correct.
22. For changes to the eligibility model (`catalogueEligibility`, `catalogueConditions`, `signalRules`, `cannotAssessRules`, `membershipPattern`, or the preference/context sentence rules): run `npx tsx scripts/check-eligibility-model.mts`. For changes to `deriveStaticAnswers`, `isResolvedFromProfile` (`app/lib/scholarships-data.ts`), or `catalogueProfileDefaults` (`app/lib/catalogue-matching.ts`): run `npx tsx scripts/check-eligibility-defaults.mts`. For changes to `/eligibility`'s resolved-question rendering or its answer-seeding/persistence effects, manually confirm three cases: an award whose questions all resolve from the profile shows no questions, no "Check eligibility" button, and its result immediately; an award with a mix shows only the unresolved questions with the counter and validation scoped to those; and a Settings change to a previously-resolved field is reflected on the next `/eligibility` visit (not masked by a stale persisted value).

23. For changes to `app/lib/home-actions.ts` or the home page's action blocks: run `npx tsx scripts/check-home-actions.mts`, and manually confirm on `/` that a block with zero rows is absent rather than empty, that each block's count matches the rows it shows, and that a failed `/api/scholarships` fetch produces the "couldn't reach the catalogue" line rather than "You're all caught up".

24. For changes to `/tracker` or `app/lib/tracker.ts`: run `npx tsx scripts/check-tracker.mts`, then on localhost with a few saved awards (one with a passed deadline, one with none) confirm the month groups and order, that the passed one reads Missed, that a stage change survives a reload, and that Result only saves once Awarded / Not awarded is picked.

24a. For changes to `app/lib/application-guide.ts`, `HowToApply.tsx`, or the static awards' `steps`/`documents`/`sourceUrl`: run `npx tsx scripts/check-application-guide.mts` (offline by default; `QSCOUT_LIVE_CHECKS=1` adds read-only checks against the live production catalogue), and manually confirm the General Bursary's How to apply shows the verified SOLUS path (Student Centre, Financial Aid tile, Online Award Applications) and the Oct 31 / Feb 15 / Aug 4 deadlines, on both `/eligibility` and its card.

25. For changes to `app/lib/award-facts.ts` or the card deadline/sort/filter UI: run `npx tsx scripts/check-award-facts.mts`.
26. For changes to `app/lib/compare.ts` or `/compare`: run `npx tsx scripts/check-compare.mts`, and manually select 2-3 awards on `/scholarships` (a 4th must be refused with a hint), follow "Compare (n)", and check the table on desktop and the stacked cards at 640px or narrower, signed in and as a guest.

Do not claim a feature works solely because TypeScript compiles. Test the user-visible state transition that was changed.

## Known limitations and technical debt

- Scholarship matching is rules-based and depends on the completeness and wording of published descriptions; incidental keyword matches (e.g. a word matching inside an unrelated larger word, or a sentence describing someone other than the applicant) are found and fixed as they surface rather than exhaustively solved up front.
- The application materials checklist (`catalogueApplicationChecklist`, `app/lib/catalogue-matching.ts`) is keyword-presence-only, like the eligibility `signalRules` it sits alongside: it can't distinguish a sentence describing what recipients (not applicants) get, or a negated statement ("no separate application is required"), from a genuine requirement. The `interview` rule's `exclude: /\brecipients?\b/i` closes the one live false-positive found so far; other categories don't yet have an equivalent guard and are fixed reactively as real false positives surface, matching how `signalRules`' false positives have historically been handled.
- The Queen's HTML parser may require maintenance when the source page changes.
- Static featured routes and live parsed awards may need more consistent identifiers and deduplication.
- Scholarship-specific answers are primarily device-local rather than synchronized across devices.
- **Fixed:** `yearLooksRelevant` in `app/lib/catalogue-matching.ts` used to mis-handle "entering [ordinal] year" phrasing for continuing students, matching it against a student's *current* year label directly instead of the year before. It now applies distinct semantics per qualifier word: "entering" shifts to `yearNumber === n - 1` (a student about to start year N is currently in year N−1), except "entering first year" and "entering [ordinal] year" for any student whose `studyStage` is `"entering-undergrad"`, which check `studyStage === "entering-undergrad"` instead — a brand-new student hasn't started year 1 yet, so no year-number shift is valid for them, whatever ordinal follows "entering"; "in" is unchanged (`yearNumber === n`, exact match); "beyond"/"after" mean the student has progressed past year N (`yearNumber > n`), not an exact match. Two related, pre-existing limitations worth tracking (found during this fix's review, no code change needed): (a) the "in" branch has an inclusive-phrasing gap — a sentence like "...including those in the graduating year" reads as an inclusive addition to a broader eligible group, but the current "in" branch turns it into a year-4-only restriction; no live award is known to hit this today. (b) "final"/"graduating" are hardcoded to map to year 4 in `ordinalNumber`, which would be wrong for a genuinely 5-year program's final year; no live example exists today because onboarding's year select caps at "Fourth year+", so this is a domain ceiling rather than a bug.
- **Fixed:** The chat assistant's panel (`app/components/ChatAssistant.tsx`) now has `role="dialog"`, a hand-rolled Tab/Shift+Tab focus trap (native `<dialog>`/`showModal()` was considered and declined, since it would make the background page inert while chat is open, which isn't the wanted behavior), Escape-to-close with focus restoration to the launcher button, and `aria-live="polite"` on the message list. Two accepted tradeoffs, not bugs: `aria-modal="false"` is set (the background stays interactive) while Tab is still trapped inside the panel — a deliberate deviation from strict ARIA guidance for a non-modal dialog, since the alternative (no trap at all) was worse for keyboard users and `aria-modal="true"` without `inert` on the background would be an equally inaccurate claim; and on reopening a conversation whose scrollback contains a message link, initial focus can land on that link instead of the message input, since it appears first in DOM order.
- **Fixed:** `AuthScreen.tsx`'s sign-up flow could land a user on onboarding/dashboard before they entered their confirmation code, because a leftover session already in the browser satisfied `app/page.tsx`'s independent auth check. See Authentication above for the fix (`signOut()` before `signUp()`) and how it was isolated from Supabase's own confirmation setting.
- **Fixed:** `ProductTour.tsx`'s spotlight could go stale mid-step when content elsewhere on the page (e.g. an async banner) shifted the target's position with no resize or scroll event to catch it. See Guided product tour above for the `requestAnimationFrame`-based fix — don't revert it back to a resize/scroll-listener pair without re-introducing this bug.
- **Fixed:** A fresh account could complete onboarding and land on the home page or `/scholarships` without the auto-start tour ever appearing, yet the "seen" flag still got permanently set. `attempt()`'s retry-then-skip path (`TARGET_RETRIES`) called `finish()` when a step's target still wasn't in the DOM — for example `CardNav`, a `dynamic({ssr:false})` import, not yet resolved on a brand-new session — and `finish()` unconditionally wrote `localStorage`, even though the overlay's `active && rect` render guard meant nothing had ever been shown. `ProductTour.tsx` now tracks a `hasShownStepRef` that only flips true once a step's spotlight actually rendered; `finish()` takes an optional `markSeen` argument, and the retry-exhausted auto-skip path passes `hasShownStepRef.current` instead of unconditionally marking the tour seen, so a run that displayed nothing is free to retry on the next page load. Explicit user dismissal (Escape, the close button, "Done") still always marks it seen.
- **Fixed:** The chat assistant launcher (`ChatAssistant.tsx`) required a full page refresh to appear right after a fresh account finished onboarding. Its own profile fetch only reruns when `userId` changes (`useEffect(..., [userId])`), but onboarding saves the profile in the same signed-in session without `userId` ever changing, so the component never learned a profile now existed. `app/lib/profile.ts`'s `saveProfile` now dispatches a `qscout-profile-saved` `window` event on every successful save path (including the legacy-column fallback), and `ChatAssistant.tsx` listens for it to refetch. This also means the launcher now picks up a `/settings` profile edit without a refresh, which it previously didn't either.
- **Audited (no fixes needed):** A full authentication/authorization audit (every page, API route, and Supabase table/policy, plus live testing against the deployed site — unauthenticated access, forged/garbage tokens, and a full cross-account IDOR test with two disposable accounts) found no vulnerabilities. The app has no `middleware.ts`; route protection comes entirely from Supabase Row Level Security (every user-owned table scopes to `auth.uid()`) plus explicit server-side session/secret checks in the three routes that need them (`/api/chat` verifies the bearer token via `supabase.auth.getUser()`; the three `/api/cron/*` routes require `CRON_SECRET`). Client-side `userId` checks are UX only, not the security boundary — verified this holds even when a client-side call is crafted with another user's ID. Two permanent regression checks came out of this: `scripts/check-schema-rls-coverage.mts` (run with plain `node`) statically asserts every table in `supabase/schema.sql` has RLS enabled and an appropriately-scoped policy — either `auth.uid()`-scoped (the default expectation), on the `INTENTIONALLY_PUBLIC_TABLES` allowlist with a `using (true)` read policy, or on the `SERVICE_ROLE_ONLY_TABLES` allowlist (added for `auth_throttle`) with a `using (false)` deny-all policy for tables with no legitimate client-side access at all; `scripts/check-api-route-auth-guards.mts` (run with `npx tsx` — see its header comment for why plain `node` can't import route files) calls the real exported route handlers with missing/forged credentials and asserts every one rejects with 401. Neither script makes live network calls; the cross-account test was run once by hand against production with full cleanup, not committed as a script, since this repo's existing checks are deliberately offline. Remaining manual-only items: periodically re-run the live verification (documented in the audit) after any change to `supabase/schema.sql`, RLS policies, or the API routes' auth checks, since neither committed script can catch drift between this file and whatever is actually deployed to the live Supabase project.
- Deadline reminder emails (`app/api/cron/deadline-reminders/route.ts`) and the chat assistant (`app/api/chat/route.ts`) are both live in production, but only cover the fraction of the catalogue where the underlying data supports them — reminders need an extractable deadline (`app/lib/deadline.ts`), and the chat assistant can only cite what's actually in the catalogue's published text.
- The chat assistant's free-tier Gemini usage means Google's free-tier terms (not a paid/enterprise tier) apply to what's sent — student names and non-sensitive profile fields, not financial/residency/identity fields, which are never sent. Worth disclosing in-app if this project's scale or audience changes.
- The current source coverage is focused on the published Queen's current-student catalogue and is not guaranteed to include every faculty-, department-, external-, or privately administered award.
- Accessibility and source freshness reporting should be expanded. `scripts/check-catalogue-question-relevance.mts` self-checks the catalogue question-matching rules and `scripts/check-catalogue-checklist.mts` self-checks checklist/quick-wins resolution (run either directly with `node scripts/check-catalogue-<name>.mts` — no `tsx`/`ts-node` needed, this Node version strips TypeScript natively); `scripts/check-teaser-cards.mts` self-checks the teaser's data-shaping helpers (run with `npx tsx scripts/check-teaser-cards.mts` — see its header comment for why plain `node` can't resolve its runtime import of `catalogue-matching.ts`). Automated parser fixtures and broader matching-rule test coverage are still limited.
- The `.ics` files this app generates (`app/lib/ics.ts`) don't implement RFC 5545's 75-octet line-folding — every generated file's `DESCRIPTION` line alone is well over that limit. Google/Apple/Outlook calendar imports are all lenient about this in practice, so it's left as-is rather than adding folding logic for a SHOULD-level spec recommendation with no observed real-world impact.
- **Moved, not removed:** the old per-card "Application status" dropdown on `/scholarships` was removed by request because a bare status picker added nothing there. Application status now lives on `/tracker` (see Important routes), which writes the same `saved_scholarships.application_status` column through `setApplicationStatus`. `app/lib/deadline-reminders.ts`'s `DONE_STATUSES` skip-logic reads that column, so marking an award Submitted or giving it a Result on `/tracker` also stops its reminder email.
- A saved award's `.ics` file uses a deterministic `UID` with no year component, so re-downloading the same award's deadline after `resolveDeadlineDate`'s year-rollover logic has advanced it to next year produces the same `UID` with a new `DTSTART` — a calendar app honoring `UID` will move the existing calendar event forward a year rather than create a second one. This is arguably the right behavior for an annually-recurring deadline, but it's an emergent consequence of using a deterministic UID, not a deliberately designed feature.
- Once a deadline has passed, the Saved tab still shows the original month/day text (e.g. "February 1"), but clicking "Add to calendar" at that point silently exports February 1 of *next* year (`resolveDeadlineDate`'s existing year-rollover logic, also used by the email reminder flow). The reminder flow never surfaces this to the student since a rolled-forward date just means no email fires; the calendar export makes the same rollover visible by putting a different year's date directly into the student's calendar. Accepted as-is, matching the reminder flow's existing behavior, but worth knowing if this ever causes confusion.
- PostHog autocapture (`app/components/PostHogProvider.tsx`) records the visible text of clicked buttons/links/form controls by default. The eligibility-group pill buttons in `Onboarding.tsx` and `settings/page.tsx` render self-disclosed identity labels (Indigenous, Black/racialized, first-generation, disability, dependant status) as their visible text, so their container elements carry a `ph-no-capture` class specifically to exclude them from autocapture — any future UI that surfaces sensitive self-disclosed data as visible clickable text must get the same treatment (or PostHog's text-masking config) rather than assuming autocapture is safe by default. Separately, `posthog.identify()` is not called anywhere in this integration (deliberately out of scope — see `docs/superpowers/specs/2026-08-30-posthog-analytics-design.md`); if a future round adds it, note that PostHog retroactively links a browser's prior anonymous events to the newly-identified person, so this exclusion needs to hold even after identification, not just before it. Separately, every PostHog event passes through `sanitiseAnalyticsEvent` (`app/lib/analytics-privacy.ts`, wired as `before_send` alongside `disable_capture_url_hashes: true`): it strips URL fragments and `access_token`/`refresh_token`/`code`/`token`/`token_hash` query params from every URL-valued property (including `$set`/`$set_once` `$initial_*`), and drops events from `/reset-password` entirely — Supabase recovery links put session tokens in that page's URL hash, which the first `$pageview` would otherwise record before Supabase clears it. Self-checked by `scripts/check-analytics-privacy.mts` (`npx tsx`); keep both in place if PostHog's config is ever touched.
- The 5 non-Queen's static awards added for broader need-based/identity-specific funding (Ontario Indigenous Student Bursary, Ontario First Generation Bursary, Bill 7 Award, TELUS Student Bursaries, Canadian Nurses Foundation Bursaries) aren't reflected in `app/lib/catalogue-matching.ts`'s `eligibilityGroupSignals` map, which only has the original 6 eligibility-group values — the new "2SLGBTQ+ student" option won't contribute to live-catalogue relevance scoring (`catalogueRelevance`) or identity-match resolution (`identityMatches`) the way the other 6 values do. Deliberately deferred rather than touching `catalogue-matching.ts` in the same round that added the static entries; add a `"2SLGBTQ+ student"` key to that map in a future round if this gap needs closing.
- The Canadian Nurses Foundation Bursaries entry (`cnf-nursing-bursary`) auto-resolves its "are you enrolled in a nursing program" question to `"no"` whenever the student's profile `program` is set to any concrete value other than `"Other"`. This relies on a real, checked fact about this codebase, not a guess: Queen's onboarding's `programs` list (`app/lib/scholarship-profile.ts`) is Arts & Science only and has no "Nursing" entry, so a genuine Queen's nursing student can only honestly select `"Other"` — any other concrete program choice safely rules the award out. If Queen's `programs` list is ever expanded to include a real Nursing option, this heuristic in `deriveStaticAnswers` must be updated to check for that value instead of the current "anything but Other" logic, or it will wrongly auto-disqualify actual nursing students.
- A feedback/upvote board (students submit ideas, upvote each other's) was designed, fully implemented, and merged (Supabase tables, RLS policies, `/feedback` page), then completely reverted in the same session after the "delete" flow surfaced a Postgres RLS error (`new row violates row-level security policy`) that resisted root-causing within a reasonable debugging window — every individual piece (JWT claims, policy text, trigger definitions) checked out correct in isolation, but the combination still failed live. The user decided it wasn't worth the further time and asked to scrap it entirely; the database tables were dropped and all code/docs reverted, so there is nothing left in the codebase from this attempt. Worth knowing before re-attempting the same feature: whatever the actual root cause was, it wasn't any of the individually-verified pieces, so a future attempt should suspect something structural about the multi-trigger RLS interaction (this table had both a `before insert` author-name trigger and a `before update` upvote-lock trigger layered with the delete policy) rather than re-checking the same pieces again.
- **Fixed:** The confirmation-code email's 8-digit code was long enough to match iOS Mail's phone-number data detector, turning the code into a tap-to-call link. The `format-detection` meta tag in `docs/email-templates/confirm-signup.html`, the `x-apple-data-detectors="false"` attribute, and splitting the digits into individually styled spans were all tried live and none reliably stopped it (Apple Mail's own detector has a known regression around this in recent iOS versions, and it concatenates rendered text across sibling elements when scanning regardless of DOM/attribute boundaries). The actual fix was shortening the OTP from 8 to 6 digits (both the Supabase project's OTP-length dashboard setting and `AuthScreen.tsx`'s input/validation) — 6 digits is below the minimum length most phone-number detectors match, so the code stops being a plausible phone number instead of trying to out-clever the detector. The `format-detection` meta tag is left in place as a harmless no-cost defense-in-depth measure. Keep `docs/email-templates/confirm-signup.html` to plain `{{ .Field }}` substitution only — see the Go-template note in Authentication above for why.

Technical debt may be removed incrementally, but do not combine a focused feature request with a large cleanup unless the cleanup is necessary for correctness.

## Good next investments

When choosing future work, prioritize:

1. source accuracy, freshness, and change detection;
2. better evidence-backed requirement extraction;
3. synchronization of scholarship answers across devices;
4. automated tests for matching and parser behavior;
5. clearer explanations of why an award matched or needs review; and
6. broader official scholarship coverage without sacrificing provenance.

The core measure of quality is not how many awards QScout displays. It is whether a Queen's student can quickly understand which funding routes are worth investigating, why they may qualify, what remains uncertain, and what to do next.
