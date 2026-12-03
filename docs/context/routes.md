# Important routes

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
| `/reset-password` | Lands from the reset email: confirms a recovery session, then lets the student set a new password (see `auth.md`) |
| `/api/cron/deadline-reminders` | Vercel Cron target that emails a one-time reminder ~7 days before a saved scholarship's deadline |
| `/scholarship` | Compatibility redirect to the scholarship section on the home page |
| `/scholarship-check` | Older compatibility route for the eligibility experience |

The legacy general-opportunity routes (`/applications`, `/closing-soon`, `/new-this-week`, `/saved-opportunities`) and the old Python/FastAPI opportunity collector (`backend/`) have been removed from the repository. Do not reintroduce them without an explicit request.
