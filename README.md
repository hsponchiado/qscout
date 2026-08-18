# QScout

QScout is a scholarship discovery and eligibility assistant built for Queen's University students. It helps you find scholarships, bursaries, and awards from the published Queen's catalogue, narrows the list using your own profile, explains the published requirements behind every question it asks, and tells you when an award looks like a strong match versus one that still needs a closer look — always pointing back to the official Queen's page for the final word.

QScout is not affiliated with, endorsed by, or operated by Queen's University. Eligibility results are guidance, not final award decisions.

## Run the app

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Configuration

Required environment variables belong in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=your-supabase-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-publishable-key
```

Only the browser-safe Supabase publishable/anon key belongs in a `NEXT_PUBLIC_` variable — never commit `.env.local`, service-role keys, or any other credential.

To connect a Supabase project: create it, add the values above, then run `supabase/schema.sql` in the SQL editor. That file also enables Row Level Security so each user can only read and write their own data.

After applying the schema, the `scholarships` table is empty until the scrape cron runs once — trigger it by hand so the app has data to show before the daily Vercel Cron entry in `vercel.json` takes over:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-deployment>/api/cron/scrape-scholarships
```

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Sign in, onboarding, and the scholarship dashboard |
| `/scholarships` | Searchable, ranked scholarship catalogue and match workspace |
| `/eligibility` | Scholarship-specific eligibility questions and results |
| `/settings` | Update your profile and scholarship-matching answers |
| `/why-qscout` | What QScout is, and how it works |
| `/api/scholarships` | Reads the persisted scholarship catalogue from the `scholarships` table |
| `/api/cron/scrape-scholarships` | Daily cron: scrapes the Queen's source pages and upserts the results into the `scholarships` table |

## Tech stack

Next.js 15 (App Router), React 19, TypeScript, Supabase (Postgres + Auth), GSAP, Three.js / React Three Fiber for the animated backgrounds.

## Contributing

See `CLAUDE.md` for the full development guide — product principles, matching model, coding conventions, and the pre-handoff verification checklist.
