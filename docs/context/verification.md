# Verification before handing off a change

Run:

```bash
npm run build
npm run lint
npm run check
git diff --check
```

`npm run check` runs every `scripts/check-*.mts`. New files matching that name are picked up automatically, so they must work offline and without `.env.local`.

`.github/workflows/ci.yml` runs lint, check and build on every pull request and every push to `main`, with no secrets. Branch protection on `main` requires a pull request with a green `verify` check, for admins too. Vercel deploys `main` separately and does not wait for the CI run on `main` itself. Green CI does not replace the manual checks below.

For UI or matching changes, also manually verify the relevant flows:

1. Sign up or sign in.
2. Complete onboarding with a fresh account or cleared local profile state.
3. Edit the same answers in `/settings` and save.
4. Open `/scholarships` and test search, filters, ordering, and pagination.
5. Confirm eight awards appear per page when enough results exist.
6. Open a Needs review award through `/eligibility`.
7. Confirm progress begins at zero for unanswered questions.
8. Press “Review eligibility” with missing answers and verify red validation borders, the per-question message, the summary and focus on the first missing question.
9. Answer all questions and verify the resulting eligibility state.
10. Confirm official links open the intended Queen's source.
11. Check desktop and mobile layouts.
12. For auth changes: sign up with a fresh account, confirm the 8-digit code screen appears (not a "check your inbox, click the link" message), and confirm both a wrong code and a resend actually work.
13. For chat assistant changes: confirm the launcher is invisible when signed out, ask something with a real catalogue answer and confirm it cites a working link, and check the browser's network tab to confirm the request body never contains `financialNeed`, `residency`, `eligibilityGroups`, or any field not explicitly on the safe-profile whitelist.
14. For scholarship-catalogue-scraping changes: trigger `GET /api/cron/scrape-scholarships` manually with the correct `CRON_SECRET` header and confirm the `scholarships` table updates; confirm `/scholarships` still renders correctly; force one source to fail (see Task 4's verification steps in `docs/superpowers/plans/2026-08-18-scholarship-catalogue-persistence.md`) and confirm that source's existing rows stay active while the others update normally.
15. For match-score/checklist changes: open a catalogue award whose card shows an "unknown" (?) checklist item, open its eligibility check, answer that specific question, return to `/scholarships`, and confirm the checklist item now shows met/flagged and the "N of M requirements confirmed" line updated.
16. For chat-link changes: ask the chat assistant about a specific award, click the resulting link, and confirm it navigates in the same tab to `/scholarships`, switches to "All routes," and the correct card scrolls into view with a fading glow — for both a catalogue-sourced award and one of the 11 static scholarships.
17. For changes to `supabase/schema.sql`, RLS policies, or an API route's auth check: run `node scripts/check-schema-rls-coverage.mts` and `npx tsx scripts/check-api-route-auth-guards.mts`. Both are offline regression checks (see "Known limitations" for what they do and don't cover) — they don't replace re-running the live verification (unauthenticated requests, forged tokens, and ideally a real cross-account test with disposable accounts) against the actual deployed Supabase project before considering an auth-related change done.
18. For changes to `app/lib/teaser-cards.ts`: run `npx tsx scripts/check-teaser-cards.mts`.
19. For changes to `app/lib/auth-throttle.ts`, `/api/auth/send-otp`, `/api/auth/send-reset`, or the limits/window: run `npx tsx scripts/check-auth-throttle.mts`, and manually sign up with a fresh address to confirm a code still arrives and "Resend code" still works — the committed script asserts the throttle/send pairing statically but never sends real mail. For changes to the `check_auth_throttle` RPC or `auth_throttle` table itself, also run `node scripts/check-schema-rls-coverage.mts` and manually re-apply the migration to a live Supabase project to confirm the SQL still runs and the throttle actually rejects a request past the limit — neither committed script executes SQL against a live database. For password-recovery changes (`/api/auth/send-reset`, `/reset-password`, the "Forgot password?" step): run `npx tsx scripts/check-auth-throttle.mts`, then by hand request a reset for a real account, open the email link and confirm the form appears, a mismatched confirm and a too-short password are rejected, success signs you in and "Continue to QScout" lands on home; reopen the same (now used) link and confirm the "expired" state, and confirm a reset request for an address with no account shows the same message as one that has an account.
20. For changes to the application materials checklist (`applicationMaterialRules`/`catalogueApplicationChecklist` in `app/lib/catalogue-matching.ts`): run `node scripts/check-catalogue-application-checklist.mts`.
21. For changes to `app/lib/ics.ts`: run `node scripts/check-ics.mts`. For changes to the "Add to calendar" button itself, manually download a file from a saved award with a real deadline and open it in a text editor to confirm the `DTSTART`/`DTEND`/`SUMMARY`/`DESCRIPTION` fields are still correct.
22. For changes to the eligibility model (`catalogueEligibility`, `catalogueConditions`, `signalRules`, `cannotAssessRules`, `membershipPattern`, or the preference/context sentence rules): run `npx tsx scripts/check-eligibility-model.mts`. For changes to `deriveStaticAnswers`, `isResolvedFromProfile` (`app/lib/scholarships-data.ts`), or `catalogueProfileDefaults` (`app/lib/catalogue-matching.ts`): run `npx tsx scripts/check-eligibility-defaults.mts`. For changes to `/eligibility`'s resolved-question rendering or its answer-seeding/persistence effects, manually confirm three cases: an award whose questions all resolve from the profile shows no questions, no "Review eligibility" button, and its result immediately; an award with a mix shows only the unresolved questions with the counter and validation scoped to those; and a Settings change to a previously-resolved field is reflected on the next `/eligibility` visit (not masked by a stale persisted value).

23. For changes to `app/lib/home-actions.ts` or the home page's action blocks: run `npx tsx scripts/check-home-actions.mts`, and manually confirm on `/` that a block with zero rows is absent rather than empty, that each block's count matches the rows it shows, and that a failed `/api/scholarships` fetch produces the "couldn't reach the catalogue" line rather than "You're all caught up".

24. For changes to `/tracker` or `app/lib/tracker.ts`: run `npx tsx scripts/check-tracker.mts`, then on localhost with a few saved awards (one with a passed deadline, one with none) confirm the month groups and order, that the passed one reads Missed, that a stage change survives a reload, and that Result only saves once Awarded / Not awarded is picked.

24a. For changes to `app/lib/application-guide.ts`, `HowToApply.tsx`, or the static awards' `steps`/`documents`/`sourceUrl`: run `npx tsx scripts/check-application-guide.mts` (offline by default; `QSCOUT_LIVE_CHECKS=1` adds read-only checks against the live production catalogue), and manually confirm the General Bursary's How to apply shows the verified SOLUS path (Student Centre, Financial Aid tile, Online Award Applications) and the Oct 31 / Feb 15 / Aug 4 deadlines, on both `/eligibility` and its card.

25. For changes to `app/lib/award-facts.ts` or the card deadline/sort/filter UI: run `npx tsx scripts/check-award-facts.mts`.
26. For changes to `app/lib/compare.ts` or `/compare`: run `npx tsx scripts/check-compare.mts`, and manually select 2-3 awards on `/scholarships` (a 4th must be refused with a hint), follow "Compare (n)", and check the table on desktop and the stacked cards at 640px or narrower, signed in and as a guest.

27. For changes to `app/lib/rag.ts`, the chat route's retrieval, or the cron's embedding step: run `npx tsx scripts/check-rag.mts`, then `npx tsx scripts/eval-retrieval.mts` and compare against the Results in `docs/superpowers/specs/2026-11-23-chat-rag-design.md`.

Do not claim a feature works solely because TypeScript compiles. Test the user-visible state transition that was changed.
