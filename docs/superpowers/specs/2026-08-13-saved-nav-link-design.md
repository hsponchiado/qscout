# Replace "Notifications" nav link with "Saved"

## Problem

The "Your profile" card in the main nav (`app/components/CardNav.tsx:14`) links to "Settings" and "Notifications." The "Notifications" link points to `/settings#notifications`, a digest-frequency picker (Weekly / Deadline reminders only / Off) that only writes to `localStorage` — no email or reminder is ever actually sent (this matches CLAUDE.md's own listed limitation: "Email notifications and deadline reminders are not yet a complete production system"). The nav item promises a working feature that isn't there.

Meanwhile, QScout already has a genuinely useful, fully working feature that fits "Your profile" much better: the Saved tab on `/scholarships`, which lists a student's bookmarked awards sorted by deadline. It just isn't reachable from the profile nav card today.

## Scope

**In scope:**
- Replace the "Notifications" nav link with a "Saved" link pointing to the Saved tab on `/scholarships`.
- Fix the gap that currently blocks this: `/scholarships` only opens the Saved tab from in-page button clicks, not from a URL query parameter — `app/scholarships/page.tsx:133` whitelists `all|matches|review|recommended` but omits `saved`.

**Out of scope:**
- The underlying digest-frequency settings UI in `/settings` (`app/settings/page.tsx:79`) stays as-is; this only changes the nav shortcut, not the settings page itself.
- Building real email/notification sending. Unrelated, larger effort, not requested.
- Any other nav item.

## Design

**`app/components/CardNav.tsx:14`** — change the "Your profile" card's second link from `{ label: "Notifications", href: "/settings#notifications" }` to `{ label: "Saved", href: "/scholarships?view=saved" }`.

**`app/scholarships/page.tsx:133`** — the view-restoring effect currently reads the `view` query param and only accepts four of the five valid `view` states (`"recommended" | "all" | "matches" | "review" | "saved"`, per the type on line 85). Add `"saved"` to the accepted list so `?view=saved` actually opens the Saved tab on load, matching how the other four tabs already deep-link.

No other files change. This is a two-line fix reusing an existing, already-tested tab (`view === "saved"` handling, the empty state, and the unresolved-award handling on lines 178-279 are all untouched and already correct).

## Testing / verification

- `npx tsc --noEmit -p .` — confirm clean compile.
- Manually load `/scholarships?view=saved` directly (paste the URL, don't click into it from the tab bar) and confirm the Saved tab is active and showing saved awards (or the empty state) on first render — this is the specific behavior the query-param fix adds.
- Click "Your profile" → "Saved" from the nav card and confirm it lands on the same Saved tab.
- Confirm "Settings" nav link and the in-page Saved tab button still work unchanged.
