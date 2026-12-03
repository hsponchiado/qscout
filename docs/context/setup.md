# Local setup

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
- `GEMINI_API_KEY`, `GEMINI_MODEL` — the chat assistant (`app/api/chat/route.ts`); `GEMINI_MODEL` defaults to `gemini-3-flash-preview` if unset. `CHAT_RETRIEVAL=full` disables retrieval (rollback/eval baseline). The scrape cron also uses `GEMINI_API_KEY` for embeddings.
- `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` — PostHog product analytics (`app/components/PostHogProvider.tsx`), mounted globally in `app/layout.tsx`. Both are safe as `NEXT_PUBLIC_` — a PostHog project API key is a write-only ingestion key, meant to be public in client bundles. `NEXT_PUBLIC_POSTHOG_HOST` defaults to `https://us.i.posthog.com` in code if unset. If `NEXT_PUBLIC_POSTHOG_KEY` is not set, analytics silently no-ops — no init call, no network request.

Never commit `.env.local`, secret keys, service-role keys, SMTP credentials, or passwords. Only browser-safe keys — the Supabase publishable/anon key and the PostHog project API key — belong in a `NEXT_PUBLIC_` variable.
