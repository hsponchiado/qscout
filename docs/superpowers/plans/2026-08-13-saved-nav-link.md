# Saved Nav Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the non-functional "Notifications" link in the profile nav card with a "Saved" link that opens the already-working Saved scholarships tab.

**Architecture:** Two one-line changes: swap the nav item's label/href in `CardNav.tsx`, and add `"saved"` to the whitelist of `view` values `/scholarships` accepts from its URL query string so the new link's target actually opens the right tab on load.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript. No new dependencies.

## Global Constraints

- Do not modify the `/settings` digest-frequency UI (`app/settings/page.tsx:79`) — only the nav shortcut changes.
- Do not touch any other nav item in `app/components/CardNav.tsx`.
- Do not modify the Saved tab's existing rendering, empty-state, or unresolved-award logic (`app/scholarships/page.tsx:178-279`) — only how its `view` state gets set from the URL on load.

---

### Task 1: Swap the nav link and make the Saved tab deep-linkable

**Files:**
- Modify: `app/components/CardNav.tsx:14`
- Modify: `app/scholarships/page.tsx:131-134`

**Interfaces:**
- Consumes: the existing `view` state type on `app/scholarships/page.tsx:85` — `useState<"recommended" | "all" | "matches" | "review" | "saved">("recommended")` — already includes `"saved"`; this task only widens which values the URL-reading effect accepts into that same state.
- Produces: no new exports; `/scholarships?view=saved` becomes a valid, working URL that opens the Saved tab on first render, matching how `?view=all`, `?view=matches`, and `?view=review` already work.

- [ ] **Step 1: Change the nav link**

In `app/components/CardNav.tsx`, line 14 currently reads:

```ts
  { label: "Your profile", color: "#9D1939", links: [{ label: "Settings", href: "/settings" }, { label: "Notifications", href: "/settings#notifications" }] }
```

Change it to:

```ts
  { label: "Your profile", color: "#9D1939", links: [{ label: "Settings", href: "/settings" }, { label: "Saved", href: "/scholarships?view=saved" }] }
```

- [ ] **Step 2: Widen the view whitelist to accept `saved`**

In `app/scholarships/page.tsx`, lines 131-134 currently read:

```ts
  useEffect(() => {
    const requestedView = new URLSearchParams(window.location.search).get("view");
    if (requestedView === "all" || requestedView === "matches" || requestedView === "review" || requestedView === "recommended") setView(requestedView);
  }, []);
```

Change the condition to also accept `"saved"`:

```ts
  useEffect(() => {
    const requestedView = new URLSearchParams(window.location.search).get("view");
    if (requestedView === "all" || requestedView === "matches" || requestedView === "review" || requestedView === "recommended" || requestedView === "saved") setView(requestedView);
  }, []);
```

- [ ] **Step 3: Type-check**

Run: `npx tsc --noEmit -p .`
Expected: `TypeScript: No errors found` (this is a plain string-literal widening against an already-declared union type, so no type errors are expected — this step exists to catch a typo, not a type-design risk).

- [ ] **Step 4: Manually verify both entry points**

With `npm run dev` running:
1. Load `http://localhost:3000/scholarships?view=saved` directly (paste the URL — do not click into the tab from the tab bar first). Confirm the "Saved" tab is already active/highlighted and its content (saved awards or the "No saved scholarships yet" empty state) is showing immediately, without needing to click the tab.
2. From any page, open the nav ("Your profile" card) and confirm it now shows "Settings" and "Saved" (not "Notifications"). Click "Saved" and confirm it lands on `/scholarships?view=saved` with the Saved tab active.
3. Click "Settings" from the same card and confirm it still opens `/settings` unchanged.
4. On `/scholarships`, click the other tab buttons (Recommended, All routes, Strong matches, Needs review) and confirm they still work exactly as before (this step is unaffected by the change, but confirms nothing else in the `view` state machine regressed).

- [ ] **Step 5: Commit**

```bash
git add app/components/CardNav.tsx app/scholarships/page.tsx
git commit -m "Replace non-functional Notifications nav link with Saved"
```

---

## Verification

1. `npx tsc --noEmit -p .` and `npm run lint` (note: `npm run lint` currently fails repo-wide with a pre-existing missing `eslint.config.js` — unrelated to this change; if still broken, note it rather than treating it as a regression) — both checked in Task 1, Step 3.
2. The four manual checks in Task 1, Step 4 — this is a UI-only change with no logic to unit test, so manual verification of both the direct URL and the nav click-through is the real correctness check.
3. Confirm `git diff --check` is clean before committing.
