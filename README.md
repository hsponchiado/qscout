# QScout

[![CI](https://github.com/hsponchiado/qscout/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/hsponchiado/qscout/actions/workflows/ci.yml)

A scholarship discovery and eligibility assistant built for Queen's University students. Live at [qscout.sponch.dev](https://qscout.sponch.dev).

QScout is not affiliated with, endorsed by, or operated by Queen's University. Eligibility results are guidance only; the official scholarship description and the awarding office always decide.

## What it does

- **Catalogue**: pulls the public Queen's current-student scholarship catalogue daily and shows it alongside a set of hand-verified featured awards.
- **Matching**: ranks awards against a short onboarding profile (program, year, study stage, standing, financial need, residency, optional eligibility groups) using deterministic, evidence-backed rules. Each award is a strong match, needs review, or doesn't look eligible.
- **Eligibility checks**: asks award-specific questions only when the profile can't answer them, and shows the published wording that caused each question.
- **Saved awards and tracker**: save awards, follow them on a deadline timeline, track application stages, export deadlines to your calendar, and get one email reminder about 7 days before a deadline.
- **Compare**: compare up to three awards side by side.
- **Chat assistant**: for signed-in students, answers questions grounded in the live catalogue (Gemini with retrieval over pgvector embeddings). Limited to 30 messages an hour per account.

## Stack

Next.js 15 (App Router), React 19, TypeScript, Supabase (Postgres, Auth, Row Level Security, pgvector), Resend, Google Gemini, PostHog, GSAP, Three.js / React Three Fiber. Hosted on Vercel.

## Getting started

```bash
npm install
cp .env.example .env.local   # fill in at least the two Supabase values
npm run dev
```

The app runs at `http://localhost:3000`. Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are needed for the base app:

| Variable | Needed for |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Cron jobs, chat session checks, auth throttling (server-only) |
| `RESEND_API_KEY`, `REMINDER_EMAIL_FROM` | Reminder and nudge emails |
| `CRON_SECRET` | Authenticating Vercel Cron requests |
| `SITE_URL` | Password-reset links and absolute URLs in emails |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Chat assistant and catalogue embeddings |
| `CHAT_RETRIEVAL` | Set to `full` to disable retrieval and send the whole catalogue |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | Product analytics (no-op when unset) |

### Database

Run `supabase/schema.sql` in your Supabase project's SQL editor. Schema changes are applied by hand, not by a migration tool. A few features also need settings in the Supabase dashboard: OTP length, Redirect URLs for `/reset-password`, and custom SMTP. See [`docs/context/auth.md`](docs/context/auth.md).

### Scheduled jobs

`vercel.json` defines three Vercel Cron jobs, each protected by `CRON_SECRET`:

| Route | Schedule (UTC) | Job |
| --- | --- | --- |
| `/api/cron/scrape-scholarships` | Daily 07:00 | Refreshes the catalogue and embeddings |
| `/api/cron/deadline-reminders` | Daily 13:00 | Sends deadline reminder emails |
| `/api/cron/profile-nudges` | Mondays 13:00 | Sends the weekly quick-wins email |

## Checks and CI/CD

```bash
npm run lint
npm run check
npm run build
```

`npm run check` runs every `scripts/check-*.mts` self-check, covering matching, parsing, auth guards, emails and other helper logic. They run offline and need no `.env.local`. To run one on its own:

```bash
npx tsx scripts/check-eligibility-model.mts
```

GitHub Actions runs the same three commands on every pull request and every push to `main` ([`ci.yml`](.github/workflows/ci.yml)). `main` is protected: changes need a pull request with a passing run. Vercel builds a preview for each pull request and deploys `main` to production.

[`docs/context/verification.md`](docs/context/verification.md) says which script and which manual checks go with each area.

## Documentation

- [`CLAUDE.md`](CLAUDE.md): development guide, product principles and conventions (the source of truth)
- [`docs/context/`](docs/context/): detailed docs for each area (routes, matching, auth, chat, and so on)
- [`PRODUCT.md`](PRODUCT.md), [`DESIGN.md`](DESIGN.md): product and design context

## License

[MIT](LICENSE)
