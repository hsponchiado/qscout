# Saved-scholarship deadline calendar export

## Problem

QScout already extracts a best-effort deadline from an award's published text (`app/lib/deadline.ts`) and uses it for two things today: sorting the Saved tab and sending a one-time email reminder ~7 days out. A student who wants the deadline in their own calendar app has no way to get it there except retyping it by hand. This is the second of the "help students more than just linking out" ideas (the first, the per-award application materials checklist, has shipped) — the user asked for this one to build on the same principle: give a concrete, useful artifact instead of just information on a page.

## Scope

**In scope:**
- A new pure helper, `buildIcsEvent`, producing a minimal, valid RFC 5545 `.ics` file for a single award's deadline.
- An "Add to calendar" action on each saved award card (`app/scholarships/page.tsx`, Saved tab only — same place the existing deadline text already renders), for both static and catalogue awards uniformly.
- Client-side, one-time file download only (a `Blob` + `<a download>`) — no new API route, no server round-trip, no new dependency.

**Out of scope (explicitly, per this round's decisions):**
- A subscribable/auto-updating calendar feed (`webcal://` URL) — real new scope (a stable per-user token, a new API route, token-security thinking) deferred to a future round if ever wanted.
- A bulk "export all saved deadlines" action — per-award only for v1.
- Inventing a time-of-day for the deadline — QScout's extraction only ever produces a day, never an hour, so the calendar event is all-day, not timed.
- Any change to `app/lib/deadline.ts`'s existing extraction/parsing logic, the existing email reminder flow, or the existing Saved-tab sort order — all unchanged.

## Design

### `buildIcsEvent`

New file `app/lib/ics.ts`:

```ts
export function buildIcsEvent(input: { title: string; date: Date; sourceUrl: string }): string
```

Produces a complete `BEGIN:VCALENDAR ... END:VCALENDAR` document (a single `VEVENT` per file, since this is a per-award download, not a bundle) with:
- `SUMMARY`: the award's title, prefixed to make the calendar entry self-explanatory out of context (e.g. "QScout: {title} — deadline").
- `DTSTART;VALUE=DATE`/`DTEND;VALUE=DATE`: the resolved deadline day as an all-day event (`DTEND` is the following day, per RFC 5545's exclusive-end convention for all-day events — this is a formatting detail, not a claim about the actual deadline, which remains the single day in `DTSTART`).
- `DESCRIPTION`: a short, honest caveat that this is QScout's best-effort extraction from the award's published text, not an official confirmation, plus the source link — mirroring the "always review the official requirements" language already used elsewhere in this app (`app/scholarship-check/page.tsx`'s result box).
- `UID`: deterministic (derived from the award's existing id/kind), so re-downloading the same award's `.ics` twice produces the same UID rather than a random one each time — the correct RFC 5545 behavior for "this is the same event."
- `DTSTAMP`: the actual current time, in the RFC 5545 UTC format the spec requires for this field (this is a required creation-timestamp field on every VEVENT, not a claim about the deadline itself).

Pure string-building, no dependency — the `.ics` format is plain text with a well-defined minimal shape, not complex enough to justify a library.

### UI

In `app/scholarships/page.tsx`, right next to the existing `{deadlineText && <p className="scholarship-save-deadline">...</p>}` line (present in both `ScholarshipCard` and `CatalogueCard`, Saved-tab only): a new small button, shown only when `resolveDeadlineDate(deadlineText)` (already-existing helper, `app/lib/deadline.ts`) resolves to an actual `Date` — never shown for deadline text QScout couldn't confidently parse into a day, since a broken/non-functional button would be worse than no button.

On click: call `buildIcsEvent`, wrap the result in a `Blob` (`type: "text/calendar"`), create an object URL, and trigger a download via a temporary `<a download="{slug}-deadline.ics">` element — the standard client-side file-download pattern, cleaned up (`URL.revokeObjectURL`) immediately after.

### Testing

New `scripts/check-ics.mts`, following this repo's established self-check convention: asserts the produced string contains required RFC 5545 fields, that an all-day event's `DTEND` is genuinely the day after `DTSTART` (not the same day, which would render as a zero-length event in most calendar apps), that the same input produces the same `UID` on repeated calls (deterministic, not random), and that the description text never claims official/final status.

## Edge cases

- **`resolveDeadlineDate` returns `null`** (deadline text present but not confidently parseable into a month/day — e.g. "before the end of term"): no "Add to calendar" button renders at all, same honesty principle as the rest of this app.
- **The resolved date has already rolled into next year** (per `resolveDeadlineDate`'s existing year-rollover logic, already used by the email-reminder flow): the `.ics` event uses whatever year that function resolved, automatically correct with no new logic needed here.
- **A very long award title**: no special handling needed — calendar apps already handle long `SUMMARY` text by wrapping/truncating in their own UI; QScout doesn't need to pre-truncate it.

## Good next steps after this ships

Per the established sequencing (each "help more" idea ships completely before the next starts), no other idea from the original brainstorm (application-writing assistance, progress dashboard, a subscribable feed version of this same export, document vault) starts until this one is fully built, reviewed, and merged.
