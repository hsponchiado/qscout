# Remove the exclusions feature entirely

## Problem

The "Anything you don't want to see?" free-text field (present in both Onboarding and Settings) is meant for exclusion phrases like "awards requiring a separate reference," but nothing about its label or affordance stops a student from answering it like the yes/no question it reads as. A student who types "No" gets `exclusions: ["No"]` stored, and `catalogueRelevance`'s exclusion check (`app/lib/catalogue-matching.ts:174`) does a bare, unanchored substring match — `text.includes(exclusion.toLowerCase())` — against each award's full lowercased text. "No" as two letters appears inside a huge number of ordinary words (**no**wn, **No**vember, in**no**vation, eco**no**mics, "**no** separate application"). Checked against the live catalogue: **74 of 155 awards (48%)** contain that substring somewhere, and each one takes a `-6` relevance penalty — larger than most positive scoring contributions — silently tanking or hiding close to half the catalogue for that student.

Rather than patch the substring-matching bug (the same class of bug already fixed once this session for the identity signal's "Blackburn" false positive), the decision is to remove the feature entirely: it's a low-value, easily-misused field, and removing it is simpler and more durable than fixing a matcher that will always be one weird input away from another false positive.

## Scope

**In scope:** every touch point of `exclusions`/`excluded_types` in the app — UI, types, persistence, matching logic, chat context, cron query, and now-orphaned CSS. See Design below for the exact file list.

**Out of scope:** the `excluded_types text[] default '{}'` column in `supabase/schema.sql`. It stays, unused — matching how this codebase already carries `career_interests`/`skills` as populated-but-no-longer-collected legacy columns rather than migrating them away. No schema migration is part of this change.

## Design

### UI removal

`app/components/Onboarding.tsx`:
- Remove `exclusions: [],` from the initial profile state (line 31).
- Remove the whole label block (line 126):
  ```tsx
  <label className={styles.exclude}>Anything you don’t want to see? <em>optional</em><input value={profile.exclusions.join(", ")} onChange={(event) => set("exclusions", event.target.value.split(",").map((value) => value.trim()).filter(Boolean))} placeholder="e.g. awards requiring a separate reference" /></label>
  ```

`app/settings/page.tsx`: remove this label block (currently the last element inside the "YOUR FUNDING SEARCH" section, immediately after the funding-amount/application-effort grid):
```tsx
<label className="settings-exclusions">Anything you don&apos;t want to see?<input value={profile.exclusions.join(", ")} onChange={(event) => update("exclusions", event.target.value.split(",").map((value) => value.trim()).filter(Boolean))} placeholder="e.g. awards requiring a separate reference" /></label>
```

### Type and persistence

`app/lib/profile.ts`: remove `exclusions: string[];` from `StudentProfile`; remove `exclusions: data.excluded_types ?? [],` from `loadProfile`; remove `excluded_types: profile.exclusions,` from both the main `saveProfile` upsert values and the legacy-schema fallback upsert.

`app/lib/catalogue-matching.ts`: remove `exclusions: string[];` from `ScholarshipContext`; remove `exclusions: [],` from `emptyContext`; remove the entire exclusion-scoring line from `catalogueRelevance`:
```ts
if (context.exclusions.some((exclusion) => text.includes(exclusion.toLowerCase()))) score -= 6;
```

### Wiring

Four `setContext` calls merge `profile.exclusions` into `ScholarshipContext` — remove `exclusions: profile.exclusions ?? current.exclusions` from each: `app/scholarship-check/page.tsx` (two call sites) and `app/scholarships/page.tsx` (two call sites).

`app/lib/chat.ts`: remove `"exclusions" |` from the safe-whitelist field-name union type; remove `exclusions` from the destructuring and the returned object in the function that builds the whitelisted subset; remove `formatProfileLine("Exclusions", profile.exclusions),` from the prompt-building call list.

`app/api/cron/profile-nudges/route.ts`: remove `excluded_types` from the `.select(...)` column list; remove `exclusions: row.excluded_types ?? [],` from the `ScholarshipContext` object built from each profile row.

### CSS cleanup

`app/components/Onboarding.module.css` (single-line minified file): the `.exclude` class appears in four places — as part of the compound selector `.fields label,.exclude{display:grid;gap:6px;color:var(--qc-178);font-size:12px;font-weight:700}` (drop `,.exclude`), as part of `.fields input,.fields select,.exclude input{...}` (drop `,.exclude input`), as part of `.label em,.exclude em{font-style:normal;font-weight:400;color:var(--qc-204)}` (drop `,.exclude em`), and as the standalone rule `.exclude{margin-top:28px}` (delete entirely).

`app/globals.css`: delete both `.settings-exclusions{color:var(--qc-113);display:grid;font-size:11px;font-weight:700;gap:6px;margin-top:16px}` and `.settings-exclusions input{background:var(--qc-91);border:1px solid var(--qc-114);border-radius:8px;color:var(--qc-93);font:500 13px 'DM Sans';height:42px;padding:0 11px}`.

## Edge cases

- **Students with existing `exclusions` data already saved**: their `excluded_types` column keeps whatever was there, but nothing in the app reads it anymore after this change, so it has zero effect going forward — the bug is neutralized for them without needing a data cleanup pass.
- **`chat.ts`'s safe-whitelist self-check** (`scripts/check-chat-prompt.mts`): confirmed this file has exactly one reference, `exclusions: ["separate reference"],` (line 22), a field in a test-fixture `StudentProfile` object literal — remove that one line. The script's actual exclusion-list assertions (`financialNeed`/`residency`/`eligibilityGroups` must never appear) are untouched by this change.
- **CSS selector removal**: dropping `,.exclude` /`,.exclude input`/`,.exclude em` from compound selectors must leave the remaining selectors' rules completely unchanged for `.fields label`, `.fields input`, `.fields select`, and `.label em` — only the `.exclude`-specific branch of each compound selector goes away.

## Testing / verification

No new `scripts/check-*.mts` script — this is a pure removal with no new logic to test. `scripts/check-chat-prompt.mts` needs its one `exclusions: ["separate reference"],` fixture line removed (see Edge Cases above). No other `scripts/check-*.mts` file references `exclusions`/`excluded_types` (confirmed via repo-wide search during design).

Standard verification: `npm run build`, `npm run lint`, `git diff --check`. Manual: complete onboarding and confirm the exclusions field no longer appears; open `/settings` and confirm the same; confirm both pages' remaining fields still render and function correctly (no layout breakage from the removed label); confirm `/scholarships` and `/eligibility` still load and score awards without error.
