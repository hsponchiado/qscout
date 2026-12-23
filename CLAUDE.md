# QScout Development Guide

Working source of truth for coding agents. `README.md` is older and loses where it conflicts. Detailed topic docs live in `docs/context/` — read the relevant one before touching that area, and update it when behavior changes.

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

```bash
npm install
npm run dev
```

`.env.local` needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`; other features need more (see `.env.example` and `docs/context/setup.md`). Never commit `.env.local` or secrets; only the Supabase anon key and PostHog project key may be `NEXT_PUBLIC_`. `supabase/schema.sql` changes are applied by hand in the Supabase SQL editor.

## Topic docs (`docs/context/`)

| File | Covers |
| --- | --- |
| `setup.md` | Env vars per feature |
| `routes.md` | Every route and what it does |
| `key-files.md` | Responsibility of each important file and its self-check script |
| `catalogue-scraping.md` | Queen's catalogue source, parser, section allowlists, deep-link `sourceUrl` |
| `matching.md` | Eligibility model (`catalogueEligibility`), signals, hard rejection, profile presence |
| `profile-persistence.md` | Profile columns, migrations, device-local answer stores, ownership guard |
| `auth.md` | OTP sign-up, Queen's-email rule, throttling, password reset, Supabase dashboard steps |
| `signed-out.md` | Teaser, guest `/scholarships`, post-auth redirects |
| `onboarding.md` | Five onboarding steps and layout |
| `scholarships-page.md` | `/scholarships` list, URL state, detail panel, save/compare, mobile |
| `eligibility-page.md` | `/eligibility` questions, review/result, resolved profile questions |
| `product-tour.md` | `ProductTour` steps and targeting contract |
| `chat.md` | Chat assistant grounding, RAG, Gemini Interactions API |
| `design.md` | Palette, backgrounds, UI conventions |
| `verification.md` | Full manual + script checklist per area |
| `known-limitations.md` | Tech debt, accepted risks, past fixes, next investments |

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

## Shipping changes (CI/CD)

`main` is live: every merge to it deploys to production through Vercel. Branch protection refuses direct pushes, including the owner's, so every change, even a README edit, goes through a pull request.

1. Start from the latest `main`: `git switch main && git pull`, then `git switch -c <branch>`.
2. Make the change and run the checks under Verification.
3. Commit, push the branch and open a PR with `gh pr create`, when the user has asked for it.
4. Wait for the `verify` check (`.github/workflows/ci.yml`: `npm ci`, lint, check, build; about 2 minutes). If it is red, read the first error with `gh run view <run-id> --log-failed`, fix it and push to the same branch.
5. The user tests the Vercel preview linked in the PR. Green CI does not replace this.
6. Merge only when the user says so, then confirm that CI on `main` and the production deploy succeeded.

- Never turn off or bypass branch protection, or weaken a check, to get a change through.
- CI has no secrets. Checks and the build must work without `.env.local`.
- If `npm ci` fails only in CI with "Missing: ... from lock file", the local npm is older than CI's. Regenerate the lockfile with CI's npm version (shown in the run's `setup-node` step): `npx npm@<version> install --package-lock-only`.
- `supabase/schema.sql` is not part of the pipeline. Its changes are still applied by hand.

## Verification

Before handing off: `npm run build`, `npm run lint`, `npm run check`, `git diff --check`. Then run the area-specific scripts and manual checks in `docs/context/verification.md`. Do not claim a feature works solely because TypeScript compiles — test the user-visible state transition.
