# /scholarships redesign: compact rows + detail panel

Source: owner request (2026-10-11). Goal: students scan awards quickly and open details when interested.

## Global Constraints

- Branch `scholarships-redesign` (based on `qscout-review-fixes`). Commit locally per task. **Never push, merge, or deploy.**
- Read `CLAUDE.md` first. Preserve branding (grainient backgrounds, existing fonts incl. Source Serif 4 / Newsreader / Cormorant, DM Sans body, brand colours), matching logic, and scholarship data. No new npm dependencies.
- Never invent summaries, amounts, deadlines, or eligibility claims. Use existing structured sources only:
  `awardFacts` / `amountLabel` (app/lib/award-facts.ts), `howToApply` / `applicationTypeLabel` / `routeContext` / `routeGroups` (app/lib/application-guide.ts), `catalogueEligibility` (app/lib/catalogue-matching.ts), static `evaluate` + `deriveStaticAnswers` (app/lib/scholarships-data.ts), `applicationTasks` / `taskProgress` + `ApplicationProgress` (app/lib/tracker.ts, app/components/ApplicationProgress.tsx), `HowToApply` component, `/compare` (app/lib/compare.ts, app/compare/page.tsx).
- Guests (`personalized` false) never see match statuses; row status shows "Not assessed".
- Keep existing behaviour that is not in scope: search, sort (Best match / A to Z for guests / Closest deadline), view tabs incl. Saved, pagination (8 per page), guided-tour `data-tour-step` targets ("summary", "tabs", "search", "card" — "card" must stay on the first visible row), `?highlight=` deep links from chat, post-auth `?save=` flow, Closed dimming.
- Accessibility: semantic HTML, keyboard access, visible focus, accessible names on icon buttons, statuses not colour-only, no nested interactive controls, reduced-motion respected.
- Before DONE: `npx tsc --noEmit -p .`, `npm run lint` (7 pre-existing warnings; no new), relevant `scripts/check-*.mts` (npx tsx), `git diff --check`. A dev server may be running on :3000 — never run `npm run build` (controller builds at the end). Update CLAUDE.md where behaviour it documents changes.

## Tasks

### Task 1: Compact rows + URL-driven detail panel shell

Files: `app/scholarships/page.tsx`, `app/scholarships/scholarships.module.css`, new `app/scholarships/AwardDetail.tsx` (shell), pure helper `app/lib/award-route.ts` + `scripts/check-award-route.mts`.

1. Replace ScholarshipCard / CatalogueCard bodies with a compact row: name (wraps, no fixed height), one audience sentence, a meta line `<amount> · <deadline + Open/Closed/Date unconfirmed> · <eligibility status>`, Save (bookmark, aria-label, aria-pressed), and a "View details" button. Remove from rows: repeated generic reason sentences ("This award looks possible…", "Your answers match…"), the warning-triangle/check mark when a text badge conveys the same status, donor history, "N of M requirements confirmed", seasonal "Also" deadlines, provenance/verification wording, reminder/calendar copy, How to apply section, requirements checklist, Compare link, eligibility/official links.
2. Audience sentence: only from published text — static `summary`; catalogue: the first requirement sentence from `catalogueRequirementSentences(award)` that states who is eligible (e.g. contains "awarded to", "open to", "students"/"student" + a qualifier), trimmed to one sentence; otherwise omit (no fabricated fallback). Put the selection logic in `award-route.ts` or a small pure helper with checks.
3. Eligibility status text on the row: "Strong match" / "Needs review" / "Not eligible" when personalized, else "Not assessed". Availability (Open/Closed/Date unconfirmed) stays separate from eligibility.
4. Detail selection lives in the URL: `?award=<kind>:<id>` added with `router.push` (Back closes it) on top of the current search/view/sort/page params; parse/validate with `award-route.ts` (`parseAwardParam`, `awardHref(currentParams, key|null)`); invalid/unknown ids show a "This award couldn't be found" state in the panel with a Close action; while the catalogue loads, show a loading state for catalogue keys.
5. Panel shell: desktop (>900px) a right-hand panel beside the list (list keeps its own scroll, filters, page); mobile (≤900px) a full-screen view with a sticky header "← Back" button. Use `role="dialog"` + `aria-modal` + focus trap + inert background ONLY on mobile full-screen; on desktop a non-modal `<aside aria-labelledby>`. Escape closes; focus returns to the originating row's "View details" button; opening focuses the panel heading. Body scroll locked only on mobile. Reduced motion: no slide animation.
6. The shell renders the award name and a placeholder slot for Task 2 content (include at minimum the Overview facts so the panel is useful: amount, deadline, application status).

### Task 2: Detail panel content

Files: `app/scholarships/AwardDetail.tsx`, CSS; reuse existing components.

Sections:
- **Overview:** name, amount (`amountLabel`), deadline (status + cycle + date), application type label, concise audience sentence; "About this award" `<details>` with the full description (catalogue `details` / static summary + application text) — donor history lives here.
- **Do I qualify?** (personalized only; guests see "Create a free profile…" note and a neutral "Check your eligibility" link): match explanation (evaluation reason), requirement groups Confirmed / Still needed / Not met / QScout can't check this with each requirement's short evidence excerpt in a `<details>` "Show published wording", existing eligibility progress (answered/total) and a prominent "Check eligibility" / "Continue eligibility check" button to `/eligibility?kind=&id=` (answers persist via the existing device-local stores).
- **How to apply:** existing `HowToApply` (route, verified destination, steps, documents, route note), existing `ApplicationProgress` checklist when saved, full deadline details (all General Bursary cycles via `awardFacts`, provenance/verification wording, uncertainty) and official source link.
Extract shared pieces from app/scholarship-check/page.tsx (requirement grouping/excerpt) into a reusable component instead of duplicating; /eligibility must keep working unchanged.

### Task 3: Saving, reminders, page-level compare

Files: `app/scholarships/page.tsx`, `AwardDetail.tsx`, CSS.

1. Save from row or panel uses the same handler/state (synced). Clicking Save never opens the panel. After saving show an accessible confirmation (`role="status"`) "Saved. …" that offers existing reminder/calendar controls only where supported (reminder email only for catalogue awards with an extractable deadline and only if the student's reminders setting is on — check the profile flag; calendar file when `awardFacts` has an Open deadline date) and never claims a reminder is on unless it is. Signed-out save keeps the existing sign-in redirect (`saveSignInHref`) with explanatory copy.
2. Remove per-row Compare. Add a page-level "Compare awards" toggle button near the tabs; when on, rows show a labelled checkbox (not nested inside another control), max 3 with an explained limit, and a compact selection bar (count, Compare → existing `/compare?items=`, Clear) that doesn't cover the chat launcher or row actions on mobile. Turning the mode off clears selection. Reuse `compareHref`.

## Verification (controller, at the end)
Desktop + 390px phone; long names, missing amounts, unknown deadlines, Closed awards, each eligibility status; open/close/refresh/direct link/Back/Forward; filters and scroll preserved; save from list and panel; compare select/clear; continue eligibility without losing answers; keyboard (Tab, Escape); light/dark.
