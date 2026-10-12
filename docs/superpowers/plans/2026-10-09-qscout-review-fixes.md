# QScout review fixes: eligibility accuracy, guidance, deadlines, mobile, guests, recovery

Source: a live-site review pasted by the owner (2026-10-09). Goal: help a student answer
(1) Do I qualify? (2) When is the deadline? (3) What exactly do I do next?

## Global Constraints

- Work on local branch `qscout-review-fixes`. Commit locally per task. **Never push, merge, or deploy.**
- Read `CLAUDE.md` first; it is the source of truth for architecture, conventions, and verification.
- **Never invent** eligibility criteria, amounts, dates, or application instructions. Every requirement,
  amount, deadline, or instruction shown must come from the award's published text (catalogue `details`,
  static `requirements`/`application`) or from an official page whose text is quoted in this plan.
- Missing information is **unknown**, never satisfied. A profile answer may be reused only when a real
  saved profile exists and the field directly answers the requirement.
- A strong match requires every essential (mandatory) published condition to be confirmed.
- Preserve branding: `grainient` backgrounds, existing fonts (DM Sans body; Newsreader / Cormorant Garamond /
  Source Serif 4 where already used), brand colours `#11335D` `#EEBD31` `#9D1939`. Red only for errors /
  unmet / ineligible.
- No new npm dependencies. Semantic HTML, labelled controls, keyboard access, visible focus states,
  reduced-motion respected.
- Do not modify real student data. Tests use fixtures. No writes to Supabase from tests.
- Pure logic lives in `app/lib/*.ts` with a runnable self-check `scripts/check-<name>.mts`
  (run with `npx tsx`), following existing check-script style (`check(name, condition)`, exit 1 on failure).
- Before reporting DONE: the task's check scripts pass, `npm run lint` shows no new warnings/errors,
  `npm run build` passes (stop any running `next dev` first; a build while dev runs corrupts `.next`),
  `git diff --check` is clean. Update `CLAUDE.md` where behaviour it documents changes.
- Keep every existing `scripts/check-*.mts` passing; if a task intentionally changes semantics an existing
  check asserts, update that check and explain why in the commit message.

## Verified official facts (General Bursary)

From https://www.queensu.ca/registrar/financial-aid/application-required/current-students/general-bursary
(fetched 2026-10-09):
- Access: Log into SOLUS Student Centre → Financial Aid tile → Online Award Applications → "Queens General
  Bursary Application" (or "Queen's Summer General Bursary Application").
- Availability / deadlines: Fall only, Fall/Winter, or Fall/Winter/Summer: available early September,
  deadline October 31. Winter only or Winter/Summer: available early January, deadline February 15.
  Summer term (undergrad and 1st-term EDU only): available early May, deadline August 4.
- Must apply each year; not automatically renewed. Incomplete or late applications are not considered.
- "By submitting a General Bursary application, you will automatically be considered for named general
  bursaries." A Named General Bursary changes only the award's name, not its value.
- Fall/Winter eligibility: currently enrolled full-time in a Queen's degree program (part-time assessed
  individually); must apply and be assessed for government student aid (Canadian citizens, PRs, U.S.
  residents) and qualify for a minimum amount; demonstrated financial need as assessed by Financial Aid
  and Awards. International students: considered only with documented extenuating circumstances.
- Application includes a budget of costs and resources for the study period.

## Tasks

### Task 1: Eligibility model (pure logic)

Files: `app/lib/catalogue-matching.ts`, `app/lib/scholarships-data.ts` (only `deriveStaticAnswers` /
`isResolvedFromProfile` if needed), new `scripts/check-eligibility-model.mts`, existing check scripts.

1. Give each catalogue requirement one of four statuses: `confirmed`, `unanswered`, `unmet`,
   `cannot-assess` (QScout can't reliably evaluate it). Expose this per requirement with its short
   evidence sentence. Keep existing exports working for callers or update callers in the same task.
2. Add explicit mandatory conditions the current signal set misses, generically (not hard-coded to one
   award): **membership** in a named club/team/organization/society ("participating members of the
   Queen's Dance Club", "member of the X"), and **enrolment load** ("full-time students"). These become
   questions whose wording names the specific organization from the text.
3. Profile defaults (`catalogueProfileDefaults`, and static `deriveStaticAnswers` resolution used by
   `/eligibility`) only apply when a real saved profile exists. With no profile (`emptyContext`), nothing
   resolves from the profile.
4. Separate three kinds of sentence: eligibility requirements (mandatory), selection preferences
   ("preference will be given", "consideration will be given", "on the basis of" criteria used to choose
   among eligible applicants) and application materials (`applicationMaterialRules`). Preferences and
   materials never gate a match.
5. Status rule: `match` only if every mandatory requirement is `confirmed`; any `unmet` mandatory → not
   eligible; otherwise `review`. `cannot-assess` mandatory requirements keep the award in review.
6. Replace score semantics: provide "N of M requirements confirmed" data; an award with zero assessed
   requirements is "Not assessed yet" (never 0%). Nothing may read as a probability of winning.
7. `scripts/check-eligibility-model.mts`: regression tests using the **real Dance Club Award text**
   (copy the `details` string for "Dance Club Award" from the live catalogue via `/api/scholarships` or
   the Queen's page; quote it verbatim in the fixture): broad yes answers without confirming membership
   and full-time must NOT produce `match`; confirming both does. Also: missing profile resolves nothing;
   partial answers stay review; a mandatory exclusion yields not eligible; a preference sentence is not a
   requirement; unassessed award reports "not assessed".

### Task 2: Eligibility UI

Files: `app/scholarship-check/page.tsx`, `app/scholarships/page.tsx` (catalogue card score line),
related CSS. Depends on Task 1's exports.

1. Fix: a signed-out or profile-less session must never say "One question was answered from your
   profile". Profile resolution happens only after a real profile loads.
2. Show requirements grouped by status (Confirmed / Still needed / Not met / QScout can't check this),
   each with its question (if any).
3. Evidence: show a short quote by default with an expandable "Show published wording"; never repeat the
   same long paragraph per question.
4. Catalogue card: replace "`N`% match · confidence" with "N of M requirements confirmed", or
   "Not assessed yet" when M assessed is 0. No probability language.
5. Keep validation (red border on unanswered required questions), progress counter, and result states.

### Task 3: Application guidance

Files: new `app/lib/application-guide.ts` + `scripts/check-application-guide.mts`,
`app/lib/scholarships-data.ts`, `app/scholarships/page.tsx`, `app/scholarship-check/page.tsx`.

1. Classify each award's application type from its published text: `automatic` (explicitly no
   application / automatically considered), `nomination` (nominated by faculty/department),
   `application`, or `unknown` (text doesn't say: show "Check the official page").
2. Build a "How to apply" model per award: destination (official link), steps (only published ones),
   required documents (reuse `catalogueApplicationChecklist` / static requirements), next action.
3. Audit official links: every static award's `sourceUrl`; catalogue anchors (fragment deep links) keep
   working. Point the General Bursary at the verified URL above with the verified SOLUS steps and
   deadlines. Any static award still on the generic Scholarships & Awards page gets a specific verified
   page if one exists (fetch it to verify; quote what you verified in the commit message) or stays generic
   with the label "Queen's Scholarships & Awards page".
4. Render the How to apply section on `/eligibility` and as an expandable section on scholarship cards,
   placing the existing documents checklist inside it.

### Task 4: Deadlines and discovery

Files: `app/lib/deadline.ts` (reuse `academicYearDeadline`, `isDeadlinePassed`), new
`app/lib/award-facts.ts` + `scripts/check-award-facts.mts`, `app/scholarships/page.tsx`, CSS.

1. Per award: deadline label with cycle (e.g. "Oct 31 · 2026–27 cycle") and status `Open`, `Closed`, or
   `Date unconfirmed` (no parseable published date). Never present a parsed recurring date as verified.
   Show it prominently on cards beside value.
2. Header shows "Catalogue fetched <date>" separately from per-award provenance ("From the published
   description" vs "Verified on official page" for awards with verified facts, e.g. General Bursary).
3. Add a sort control (Best match / Deadline soonest) and filters: application type (from Task 3) and
   published amount (Any / Under $1,000 / $1,000–$5,000 / Over $5,000 / Amount not published), parsing
   amounts only from published text. Unknown deadlines/amounts are clearly labelled, never hidden as zero.
4. Surface existing "Add to calendar" and reminder info where a deadline is Open.

### Task 5: Mobile navigation

Files: `app/scholarships/page.tsx`, `app/scholarships/scholarships.module.css`, possibly
`app/globals.css` (chat launcher / theme toggle offsets).

1. At ≤640px, every catalogue view (Recommended, All routes, Strong matches, Needs review, Saved) is
   visible without horizontal scrolling: wrapping chips or a labelled native `<select>`; Saved always one
   tap away.
2. Touch targets ≥44px; body text ≥15px on mobile; concise card summaries with expandable evidence.
3. Fixed controls (chat launcher, theme toggle) never cover content or actions (bottom padding / safe-area).
4. Dropdown/select text and background meet contrast in light and dark themes.

### Task 6: First-time and signed-out experience

Files: `app/scholarships/page.tsx`, `app/components/ScholarshipTeaser.tsx`, `app/lib/teaser-cards.ts`
(+ its check script), `app/components/AuthScreen.tsx`, `app/page.tsx`.

1. Guests on `/scholarships`: no personalized "Recommended for you" or "0 strong matches" as if assessed.
   Default to All routes with a notice: complete a profile to get personalized matching.
2. A clear "Browse scholarships" link from the signed-out landing / auth screen to `/scholarships`.
3. Teaser sample cards lead with who qualifies, published value, deadline, application type; donor
   history moves into an expandable "About this award".
4. Preserve intended destination through sign-in: e.g. saving an award while signed out sends the user to
   sign in with `?next=` and returns them (and completes the save) after authentication.
5. Explain storage truthfully (verify in code first): profile and saved awards sync to the account;
   eligibility answers are stored on this device.

### Task 7: Password recovery

Files: `app/components/AuthScreen.tsx`, new `app/reset-password/page.tsx`, new
`app/api/auth/send-reset/route.ts`, `app/lib/auth-throttle.ts` (reuse), `scripts/check-auth-throttle.mts`
(extend), `CLAUDE.md`.

1. "Forgot password?" on sign-in → email form → `POST /api/auth/send-reset`, which consumes the existing
   per-email and per-IP throttle (separate counter namespace from OTP) and then calls Supabase
   `resetPasswordForEmail` with `redirectTo` = site origin + `/reset-password` (localhost and production).
   Respond identically whether or not the account exists.
2. `/reset-password`: handles the recovery session, new password + confirm with validation, states for
   loading, success (link to sign in / home), expired or invalid link, and errors.
3. Document the manual Supabase step in `CLAUDE.md`: add `http://localhost:3000/reset-password` and the
   production URL to Auth → URL Configuration → Redirect URLs, and review the "Reset password" email
   template. Exclude `/reset-password` from the sitemap.

### Task 8: Shared application routes

Files: `app/lib/application-guide.ts` (from Task 3), `app/scholarships/page.tsx`, `app/scholarship-check/page.tsx`.

1. Group awards that share a verified application route (from published text), e.g. catalogue awards that
   say to submit an "Awards with Separate Application form", and the General Bursary's automatic
   consideration for named general bursaries (verified quote above).
2. Explain the relationship on the award ("One application also considers you for…") without implying
   multiple guaranteed payouts or separate applications.

### Task 9: Award comparison

Files: new `app/compare/page.tsx` + CSS, `app/scholarships/page.tsx`, pure helper in
`app/lib/award-facts.ts` / `application-guide.ts`.

1. Let students pick 2–3 awards to compare (compare toggle on cards, sticky "Compare (n)" bar).
2. `/compare?items=kind:id,...` shows requirements, amount, deadline + status, application type/route, and
   required documents side by side; on mobile, stacked cards or a scrollable table with sticky labels.

### Task 10: Actionable saved awards

Files: `app/lib/tracker.ts`, `app/tracker/page.tsx`, `app/scholarships/page.tsx` (Saved tab),
`app/lib/profile.ts` (`LOCAL_SCHOLARSHIP_DATA_KEYS`).

1. Each saved award shows its next unfinished task and progress, built from its application materials
   (Task 3 / `catalogueApplicationChecklist`) plus the existing tracker stage (`application_status`), e.g.
   "Next: request a reference letter · 1 of 4 done".
2. Material ticks persist device-locally under a new key added to `LOCAL_SCHOLARSHIP_DATA_KEYS` (so the
   account-ownership guard and sign-out clear it), namespaced by award key.
3. Reuse tracker statuses, reminders, and calendar; do not rebuild them.
