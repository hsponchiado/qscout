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
- GSAP for navigation animation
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

Never commit `.env.local`, secret keys, service-role keys, SMTP credentials, or passwords. Only the browser-safe Supabase publishable/anon key belongs in a `NEXT_PUBLIC_` variable.

## Important routes

| Route | Purpose |
| --- | --- |
| `/` | Authentication, onboarding, and the scholarship-focused home experience |
| `/scholarships` | Searchable, ranked scholarship catalogue and match workspace, including a Saved tab |
| `/eligibility` | Scholarship-specific eligibility questions and results |
| `/settings` | Update profile and scholarship matching answers; sign out |
| `/why-qscout` | Explains what QScout is, how matching works, and that it is not an official Queen's product |
| `/api/scholarships` | Fetch and parse the public Queen's current-student scholarship catalogue |
| `/scholarship` | Compatibility redirect to the scholarship section on the home page |
| `/scholarship-check` | Older compatibility route for the eligibility experience |

The legacy general-opportunity routes (`/applications`, `/closing-soon`, `/new-this-week`, `/saved-opportunities`) and the old Python/FastAPI opportunity collector (`backend/`) have been removed from the repository. Do not reintroduce them without an explicit request.

## Key files

| File | Responsibility |
| --- | --- |
| `app/page.tsx` | Main authentication, onboarding, and scholarship dashboard flow |
| `app/components/Onboarding.tsx` | Four-step scholarship-focused onboarding form |
| `app/components/CardNav.tsx` | Animated QScout navigation |
| `app/components/SilkBackground.tsx` | Reusable React Three Fiber Silk shader background (blue, used on `/scholarships`) |
| `app/components/WebThreadsBackground.tsx` | Reusable React Three Fiber "Web Threads" shader background (used on `/eligibility`) |
| `app/scholarships/page.tsx` | Catalogue loading, filtering, ranking, search, pagination, saved-tab deadline sorting, and scholarship cards |
| `app/scholarship-check/page.tsx` | Eligibility questionnaire, validation, persistence, and match result |
| `app/eligibility/page.tsx` | Public eligibility route entry point |
| `app/settings/page.tsx` | Editable scholarship profile settings and account sign-out |
| `app/why-qscout/page.tsx` | Static "what is QScout" explainer page |
| `app/api/scholarships/route.ts` | Server-side Queen's catalogue fetcher and HTML parser |
| `app/lib/catalogue-matching.ts` | Deterministic, sentence-scoped rule matching that generates and evaluates eligibility questions for live catalogue awards, each with a quoted published-wording evidence sentence |
| `app/lib/saved-scholarships.ts` | Supabase-backed saved-scholarship persistence |
| `app/lib/deadline.ts` | Best-effort deadline extraction and sort-key helpers |
| `app/lib/profile.ts` | Supabase profile loading and saving, including legacy-schema fallback |
| `app/lib/scholarship-profile.ts` | Shared scholarship profile options and types |
| `supabase/schema.sql` | Database schema; Row Level Security is enabled on every table, scoped to `auth.uid()` where a table has an owner column |
| `public/qscout-logo.png` | Current transparent QScout logo |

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

## Matching model

Matching is currently deterministic and rules-based, not AI-generated. It uses available profile information such as:

- program and year;
- study stage;
- academic standing;
- financial need;
- citizenship or residency;
- optional eligibility groups;
- preferred funding amount;
- acceptable application effort; and
- excluded scholarship types or conditions.

The catalogue should present strong matches before items needing review. A result must not be labelled a strong match merely because it contains generic scholarship wording. Hard requirements should be supported by published evidence.

When generating scholarship-specific questions:

- quote or concisely display the relevant published requirement beside the question;
- do not ask a generic GPA question unless the source actually describes an academic condition;
- include the exact threshold when the source publishes one;
- do not infer protected identity, citizenship, financial need, disability, Indigenous identity, or athletic status;
- use profile data instead of repeating onboarding questions; and
- preserve an honest “Needs review” state when the source is ambiguous.

## Profile and persistence

Authentication and durable user profiles use Supabase. The profile currently supports scholarship-specific fields including:

- `study_stage`
- `academic_standing`
- `financial_need`
- `residency`
- `eligibility_groups`
- `funding_amount`
- `application_effort`

Run the relevant statements in `supabase/schema.sql` when connecting an older Supabase project that does not yet have these columns.

`app/lib/profile.ts` performs a full upsert and includes a fallback for older database schemas. Keep that compatibility path until all active environments have migrated.

Individual scholarship answers are currently saved on the user's device. When changing their storage format:

- namespace values by scholarship identifier;
- do not count placeholder values as answered;
- preserve backward compatibility or migrate existing values;
- avoid storing more sensitive information than the matcher needs; and
- clearly distinguish an unanswered value from “I'm not sure.”

## Onboarding

The current onboarding is scholarship-focused and has four stages:

1. Name, Queen's program, and year.
2. Study stage, academic standing, financial need, and residency.
3. Optional eligibility groups.
4. Scholarship preferences, preferred funding amount, acceptable application effort, and exclusions.

Do not restore broad career interests or general skills questions. Every onboarding field should improve scholarship filtering, ranking, or eligibility checking. Settings should mirror these answers so students can update them later.

## Scholarship workspace behavior

The catalogue currently provides:

- live awards parsed from the published Queen's catalogue;
- static featured funding routes where useful;
- search across scholarship names and available descriptions;
- Recommended, All routes, Strong matches, Needs review, and Saved filters;
- a Saved tab sorted by match status then best-effort deadline;
- six scholarships per page;
- a three-column desktop grid with responsive smaller layouts;
- strong matches sorted before review items;
- requirements collapsed by default; and
- links from review cards to `/eligibility`.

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

## Visual design

Primary brand palette:

- Blue: `#11335D`
- Yellow: `#EEBD31`
- Red: `#9D1939`

The scholarship catalogue uses the blue Silk background. Eligibility uses the red Silk background. Preserve text contrast, readable card surfaces, and reduced-motion/accessibility behavior when changing animation.

Use the current QScout logo at `public/qscout-logo.png`. Avoid Queen's trademarks or language that suggests official affiliation.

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
5. Confirm six awards appear per page when enough results exist.
6. Open a Needs review award through `/eligibility`.
7. Confirm progress begins at zero for unanswered questions.
8. Press “Check eligibility” with missing answers and verify red validation borders.
9. Answer all questions and verify the resulting eligibility state.
10. Confirm official links open the intended Queen's source.
11. Check desktop and mobile layouts.

Do not claim a feature works solely because TypeScript compiles. Test the user-visible state transition that was changed.

## Known limitations and technical debt

- Scholarship matching is rules-based and depends on the completeness and wording of published descriptions; incidental keyword matches (e.g. a word matching inside an unrelated larger word, or a sentence describing someone other than the applicant) are found and fixed as they surface rather than exhaustively solved up front.
- The Queen's HTML parser may require maintenance when the source page changes.
- Static featured routes and live parsed awards may need more consistent identifiers and deduplication.
- Scholarship-specific answers are primarily device-local rather than synchronized across devices.
- Email notifications and deadline reminders are not yet a complete production system — the Saved tab tracks deadlines, but nothing currently sends a reminder.
- The current source coverage is focused on the published Queen's current-student catalogue and is not guaranteed to include every faculty-, department-, external-, or privately administered award.
- Accessibility and source freshness reporting should be expanded. `scripts/check-catalogue-question-relevance.mts` self-checks the catalogue question-matching rules (run with `node scripts/check-catalogue-question-relevance.mts`), but automated parser fixtures and broader matching-rule test coverage are still limited.

Technical debt may be removed incrementally, but do not combine a focused feature request with a large cleanup unless the cleanup is necessary for correctness.

## Good next investments

When choosing future work, prioritize:

1. source accuracy, freshness, and change detection;
2. better evidence-backed requirement extraction;
3. synchronization of scholarship answers across devices;
4. an application-status tracker and deadline reminders (saved scholarships with deadline sorting already exist — see `app/lib/saved-scholarships.ts` and the Saved tab on `/scholarships`);
5. automated tests for matching and parser behavior;
6. clearer explanations of why an award matched or needs review; and
7. broader official scholarship coverage without sacrificing provenance.

The core measure of quality is not how many awards QScout displays. It is whether a Queen's student can quickly understand which funding routes are worth investigating, why they may qualify, what remains uncertain, and what to do next.
