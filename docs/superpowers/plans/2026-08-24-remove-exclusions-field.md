# Remove Exclusions Feature Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the "Anything you don't want to see?" exclusions feature entirely — UI, types, persistence, matching logic, chat context, and cron query — retiring the buggy substring-matching exclusion score along with it.

**Architecture:** A pure deletion across 12 existing files, no new files, no new logic. The database's `excluded_types` column is left in place, unused — matching this codebase's existing convention of not migrating away legacy-but-harmless columns (e.g. `career_interests`/`skills`).

**Tech Stack:** Next.js 15, TypeScript, plain CSS.

## Global Constraints

- No database migration — `supabase/schema.sql`'s `excluded_types` column stays as-is, unused.
- Every touch point of `exclusions`/`excluded_types` across the app must be removed, not just the two UI fields — leaving the matching-logic effect wired up would keep the bug silently applying to anyone with existing exclusions data, with no way to ever clear it via UI again.
- CSS rules that become unused once the JSX is removed must be cleaned up, not left orphaned.

---

### Task 1: Remove the exclusions feature end-to-end

**Files:**
- Modify: `app/lib/catalogue-matching.ts:14-32, 174`
- Modify: `app/lib/profile.ts:5-23, 40-58, 92-134`
- Modify: `app/lib/chat.ts:4-44`
- Modify: `app/components/Onboarding.tsx:31, 126`
- Modify: `app/components/Onboarding.module.css`
- Modify: `app/settings/page.tsx:87`
- Modify: `app/globals.css`
- Modify: `app/scholarship-check/page.tsx` (two `setContext` call sites)
- Modify: `app/scholarships/page.tsx` (two `setContext` call sites)
- Modify: `app/api/cron/profile-nudges/route.ts`
- Modify: `scripts/check-chat-prompt.mts:22`

**Interfaces:**
- Consumes: nothing new.
- Produces: `ScholarshipContext` (in `app/lib/catalogue-matching.ts`) and `StudentProfile` (in `app/lib/profile.ts`) no longer have an `exclusions` field. Every other file in this task consumes one or both of those types and must be updated to match — this task is not done until every reference compiles cleanly with the field gone.

- [ ] **Step 1: Remove `exclusions` from `ScholarshipContext` and the exclusion-scoring line**

In `app/lib/catalogue-matching.ts`, find:

```ts
export type ScholarshipContext = {
  studyStage: string;
  residency: string;
  academicStanding: string;
  program: string;
  year: string;
  interests: string[];
  skills: string[];
  opportunityTypes: string[];
  exclusions: string[];
  financialNeed?: string;
  eligibilityGroups?: string[];
  fundingAmount?: string;
  applicationEffort?: string;
};
```

Replace it with:

```ts
export type ScholarshipContext = {
  studyStage: string;
  residency: string;
  academicStanding: string;
  program: string;
  year: string;
  interests: string[];
  skills: string[];
  opportunityTypes: string[];
  financialNeed?: string;
  eligibilityGroups?: string[];
  fundingAmount?: string;
  applicationEffort?: string;
};
```

Then find:

```ts
export const emptyContext: ScholarshipContext = { studyStage: "current-undergrad", residency: "unsure", academicStanding: "unsure", program: "", year: "", interests: [], skills: [], opportunityTypes: [], exclusions: [], financialNeed: "unsure", eligibilityGroups: [], fundingAmount: "any", applicationEffort: "any" };
```

Replace it with:

```ts
export const emptyContext: ScholarshipContext = { studyStage: "current-undergrad", residency: "unsure", academicStanding: "unsure", program: "", year: "", interests: [], skills: [], opportunityTypes: [], financialNeed: "unsure", eligibilityGroups: [], fundingAmount: "any", applicationEffort: "any" };
```

Then find, inside `catalogueRelevance`:

```ts
  if (/research|leadership|community|volunteer|exchange|travel|practicum|design|essay|poetry|music|drama/.test(text) && profileTokens(context.interests).some((token) => text.includes(token))) score += 2;
  if (context.exclusions.some((exclusion) => text.includes(exclusion.toLowerCase()))) score -= 6;
  if (context.eligibilityGroups?.some((group) => eligibilityGroupSignals[group]?.some((signal) => text.includes(signal)))) score += 4;
```

Replace it with:

```ts
  if (/research|leadership|community|volunteer|exchange|travel|practicum|design|essay|poetry|music|drama/.test(text) && profileTokens(context.interests).some((token) => text.includes(token))) score += 2;
  if (context.eligibilityGroups?.some((group) => eligibilityGroupSignals[group]?.some((signal) => text.includes(signal)))) score += 4;
```

- [ ] **Step 2: Remove `exclusions` from `StudentProfile` and its load/save mapping**

In `app/lib/profile.ts`, find:

```ts
export type StudentProfile = {
  name: string;
  university: string;
  program: string;
  year: string;
  interests: string[];
  skills: string[];
  opportunityTypes: string[];
  exclusions: string[];
  studyStage?: string;
```

Replace it with:

```ts
export type StudentProfile = {
  name: string;
  university: string;
  program: string;
  year: string;
  interests: string[];
  skills: string[];
  opportunityTypes: string[];
  studyStage?: string;
```

Then find, inside `loadProfile`:

```ts
    skills: data.skills ?? [],
    opportunityTypes: [],
    exclusions: data.excluded_types ?? [],
    studyStage: data.study_stage ?? undefined,
```

Replace it with:

```ts
    skills: data.skills ?? [],
    opportunityTypes: [],
    studyStage: data.study_stage ?? undefined,
```

Then find, inside `saveProfile`'s main `values` object:

```ts
    career_interests: profile.interests,
    skills: profile.skills,
    excluded_types: profile.exclusions,
    study_stage: profile.studyStage ?? null,
```

Replace it with:

```ts
    career_interests: profile.interests,
    skills: profile.skills,
    study_stage: profile.studyStage ?? null,
```

Then find, inside `saveProfile`'s legacy-fallback upsert:

```ts
    career_interests: profile.interests,
    skills: profile.skills,
    excluded_types: profile.exclusions,
  });
  if (legacy.error) throw legacy.error;
```

Replace it with:

```ts
    career_interests: profile.interests,
    skills: profile.skills,
  });
  if (legacy.error) throw legacy.error;
```

- [ ] **Step 3: Remove `exclusions` from the chat assistant's safe-profile whitelist**

In `app/lib/chat.ts`, find:

```ts
export type SafeProfile = Partial<Pick<StudentProfile,
  "name" | "program" | "year" | "studyStage" | "academicStanding" |
  "fundingAmount" | "applicationEffort" | "opportunityTypes" |
  "exclusions" | "interests" | "skills"
>>;
```

Replace it with:

```ts
export type SafeProfile = Partial<Pick<StudentProfile,
  "name" | "program" | "year" | "studyStage" | "academicStanding" |
  "fundingAmount" | "applicationEffort" | "opportunityTypes" |
  "interests" | "skills"
>>;
```

Then find:

```ts
export function buildSafeProfileSubset(profile: StudentProfile): SafeProfile {
  const { name, program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, exclusions, interests, skills } = profile;
  return { name, program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, exclusions, interests, skills };
}
```

Replace it with:

```ts
export function buildSafeProfileSubset(profile: StudentProfile): SafeProfile {
  const { name, program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, interests, skills } = profile;
  return { name, program, year, studyStage, academicStanding, fundingAmount, applicationEffort, opportunityTypes, interests, skills };
}
```

Then find, inside `buildSystemPrompt`'s `profileLines` array:

```ts
    formatProfileLine("Funding routes of interest", profile.opportunityTypes),
    formatProfileLine("Exclusions", profile.exclusions),
    formatProfileLine("Interests", profile.interests),
```

Replace it with:

```ts
    formatProfileLine("Funding routes of interest", profile.opportunityTypes),
    formatProfileLine("Interests", profile.interests),
```

- [ ] **Step 4: Remove the exclusions field from the chat-prompt test fixture**

In `scripts/check-chat-prompt.mts`, find:

```ts
  exclusions: ["separate reference"],
```

Delete this line entirely.

- [ ] **Step 5: Remove the exclusions input from Onboarding**

In `app/components/Onboarding.tsx`, find:

```ts
  exclusions: [],
```

Delete this line entirely (part of the initial profile state object).

Then find:

```tsx
          <label className={styles.exclude}>Anything you don’t want to see? <em>optional</em><input value={profile.exclusions.join(", ")} onChange={(event) => set("exclusions", event.target.value.split(",").map((value) => value.trim()).filter(Boolean))} placeholder="e.g. awards requiring a separate reference" /></label>
        </div>}
```

Replace it with:

```tsx
        </div>}
```

- [ ] **Step 6: Remove the now-unused `.exclude` CSS rules**

In `app/components/Onboarding.module.css` (a single-line minified file), find this exact substring:

```
.fields label,.exclude{display:grid;gap:6px;color:var(--qc-178);font-size:12px;font-weight:700}
```

Replace it with:

```
.fields label{display:grid;gap:6px;color:var(--qc-178);font-size:12px;font-weight:700}
```

Then find:

```
.fields input,.fields select,.exclude input{background:var(--qc-179);border:1px solid var(--qc-180);border-radius:9px;color:var(--qc-183);font:400 14px 'DM Sans',sans-serif;height:45px;padding:0 12px;width:100%;outline-color:var(--qc-72)}
```

Replace it with:

```
.fields input,.fields select{background:var(--qc-179);border:1px solid var(--qc-180);border-radius:9px;color:var(--qc-183);font:400 14px 'DM Sans',sans-serif;height:45px;padding:0 12px;width:100%;outline-color:var(--qc-72)}
```

Then find:

```
.label em,.exclude em{font-style:normal;font-weight:400;color:var(--qc-204)}.exclude{margin-top:28px}.actions
```

Replace it with:

```
.label em{font-style:normal;font-weight:400;color:var(--qc-204)}.actions
```

- [ ] **Step 7: Remove the exclusions input from Settings**

In `app/settings/page.tsx`, find:

```tsx
<label className="settings-exclusions">Anything you don&apos;t want to see?<input value={profile.exclusions.join(", ")} onChange={(event) => update("exclusions", event.target.value.split(",").map((value) => value.trim()).filter(Boolean))} placeholder="e.g. awards requiring a separate reference" /></label></section>
```

Replace it with:

```tsx
</section>
```

- [ ] **Step 8: Remove the now-unused `.settings-exclusions` CSS rules**

In `app/globals.css`, find this exact substring:

```
.settings-exclusions{color:var(--qc-113);display:grid;font-size:11px;font-weight:700;gap:6px;margin-top:16px}.settings-exclusions input{background:var(--qc-91);border:1px solid var(--qc-114);border-radius:8px;color:var(--qc-93);font:500 13px 'DM Sans';height:42px;padding:0 11px}
```

Delete this exact substring entirely (leaving whatever CSS rule immediately follows it untouched).

- [ ] **Step 9: Remove `exclusions` from the four `setContext` merge calls**

In `app/scholarship-check/page.tsx`, this exact line appears twice — replace both occurrences:

```tsx
setContext((current) => ({ ...current, ...profile, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes, exclusions: profile.exclusions ?? current.exclusions }));
```

with:

```tsx
setContext((current) => ({ ...current, ...profile, interests: profile.interests ?? current.interests, skills: profile.skills ?? current.skills, opportunityTypes: profile.opportunityTypes ?? current.opportunityTypes }));
```

In `app/scholarships/page.tsx`, the identical line also appears twice — apply the identical replacement to both occurrences.

- [ ] **Step 10: Remove `excluded_types` from the profile-nudges cron query**

In `app/api/cron/profile-nudges/route.ts`, find:

```ts
    .select("id, program, year_of_study, career_interests, skills, excluded_types, study_stage, academic_standing, financial_need, residency, eligibility_groups, funding_amount, application_effort")
```

Replace it with:

```ts
    .select("id, program, year_of_study, career_interests, skills, study_stage, academic_standing, financial_need, residency, eligibility_groups, funding_amount, application_effort")
```

Then find:

```ts
      interests: row.career_interests ?? [],
      skills: row.skills ?? [],
      opportunityTypes: [],
      exclusions: row.excluded_types ?? [],
      financialNeed: row.financial_need ?? emptyContext.financialNeed,
```

Replace it with:

```ts
      interests: row.career_interests ?? [],
      skills: row.skills ?? [],
      opportunityTypes: [],
      financialNeed: row.financial_need ?? emptyContext.financialNeed,
```

- [ ] **Step 11: Verify everything compiles and passes**

Run:
```bash
npm run build
npm run lint
git diff --check
node scripts/check-chat-prompt.mts
```

Expected: clean build (no TypeScript errors about the removed `exclusions` field anywhere), no new lint errors, no whitespace errors, and `check-chat-prompt.mts` prints `All checks passed.`

- [ ] **Step 12: Manual verification**

Start the dev server (`npm run dev`) and confirm:
- Onboarding's funding-preferences step no longer shows the "Anything you don't want to see?" field, and the step's remaining layout (funding routes, award size, application effort) still looks correct with no leftover gap or spacing issue from the removed field.
- `/settings`'s "YOUR FUNDING SEARCH" section no longer shows the field, and the section still renders correctly ending at the application-effort dropdown.
- `/scholarships` still loads and awards still show scores/status without errors (confirms `catalogueRelevance` still runs correctly with the exclusion branch removed).

- [ ] **Step 13: Commit**

```bash
git add app/lib/catalogue-matching.ts app/lib/profile.ts app/lib/chat.ts app/components/Onboarding.tsx app/components/Onboarding.module.css app/settings/page.tsx app/globals.css app/scholarship-check/page.tsx app/scholarships/page.tsx app/api/cron/profile-nudges/route.ts scripts/check-chat-prompt.mts
git commit -m "fix: remove the exclusions feature (unanchored substring matching hid ~48% of the catalogue for a bare 'no' answer)"
```
