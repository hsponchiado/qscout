# Chat assistant accessibility fixes

## Problem

`app/components/ChatAssistant.tsx`'s floating chat panel is a known, documented accessibility gap in CLAUDE.md's "Known limitations and technical debt" section: no `role="dialog"`, no focus trap, no Escape-to-close. A keyboard or screen-reader user who opens the assistant has no reliable way to know it's a dialog, can tab focus out of it into the rest of the page mid-conversation, and has no keyboard shortcut to close it.

## Scope

**In scope:** `app/components/ChatAssistant.tsx` only — `role="dialog"`, a hand-rolled focus trap (Tab/Shift+Tab cycling), Escape-to-close with focus restoration to the launcher button, initial-focus-on-open, and `aria-live="polite"` on the message list so new replies are announced automatically.

**Out of scope:**
- Native `<dialog>` + `showModal()`. Considered and rejected: it would make the rest of the page inert while chat is open, which changes the current non-blocking floating-widget behavior — a product decision, not an accessibility fix, and explicitly declined.
- Any visual/CSS redesign. The panel's existing anchored-bottom-right positioning, sizing, and styling are untouched.
- Automated test coverage. This repo has no browser/DOM testing framework (`scripts/check-*.mts` scripts are pure Node assert scripts for logic/data-shape correctness — matching, parsing, email content — not interaction testing), and adding one would be disproportionate for a focused accessibility fix. See Testing section below for what verification is actually possible.

## Design

### Focus management and keyboard behavior

Two new refs: `launcherRef` (on the toggle button) and `panelRef` (on the panel `<div>`, distinct from the existing `listRef` which only covers the scrollable message list). One new `useEffect`, declared alongside the component's three existing effects (before the `if (!userId) return null;` early return, since hooks must run unconditionally every render):

```tsx
useEffect(() => {
  if (!open) return;
  const panel = panelRef.current;
  if (!panel) return;
  const getFocusable = () => Array.from(panel.querySelectorAll<HTMLElement>('input, button, a[href], [tabindex]:not([tabindex="-1"])')).filter((element) => !element.hasAttribute("disabled"));
  getFocusable()[0]?.focus();

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      launcherRef.current?.focus();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = getFocusable();
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  document.addEventListener("keydown", onKeyDown);
  return () => document.removeEventListener("keydown", onKeyDown);
}, [open]);
```

- **On open:** focus moves to the first focusable element inside the panel (the message input), so a keyboard user can start typing immediately.
- **Tab / Shift+Tab:** cycles only among the panel's own focusable elements (input, send button, and any links rendered inside past assistant messages via `renderMessageText`). The launcher/X button stays outside the trap — it remains mouse-reachable at all times, and Escape covers the keyboard close path, so nothing becomes unreachable.
- **Escape:** closes the panel and returns focus to the launcher button, so a keyboard user doesn't lose their place on the page.
- The focusable-element list is recomputed on every Tab press (not cached), so the send button's `disabled` state (which changes as the user types) never breaks the trap boundary.

### ARIA

The panel `<div>` gains `role="dialog"`, `aria-modal="false"` (explicit, not omitted — signals to assistive tech that the rest of the page is deliberately still interactive, matching the non-blocking decision), and `aria-label="QScout Assistant"`.

The messages container (`.messages`, already has `ref={listRef}`) gains `aria-live="polite"`, so a screen reader announces new assistant replies as they arrive without the user needing to navigate back into the message list to notice them.

### Exact JSX changes

- Launcher button: add `ref={launcherRef}`.
- Panel div: add `ref={panelRef} role="dialog" aria-modal="false" aria-label="QScout Assistant"`.
- Messages div: add `aria-live="polite"` alongside the existing `ref={listRef}`.

## Edge cases

- **Messages list is empty** (first open, before any conversation): the focusable-elements query still finds the input and send button, so the trap and initial focus both work correctly with zero message links present.
- **Send button's `disabled` state changes while the panel is open** (typing/clearing the input, or while a reply is in flight): already handled — see "recomputed on every Tab press" above.
- **User closes via clicking the launcher/X button instead of Escape**: focus naturally lands on the button already, since clicking a button focuses it in every major browser — no extra code needed for that path, only the Escape path needs an explicit `.focus()` call.
- **Component unmounts while `open` is true** (e.g. sign-out happens while chat is open, `if (!userId) return null;` fires): the effect's cleanup function removes the `keydown` listener normally via React's unmount cleanup, no leak.
- **All focusable elements briefly disabled at once** (both the input and send button disable simultaneously the instant a message is submitted): the panel itself gets `tabIndex={-1}` so it can receive programmatic focus as a fallback — if Tab is pressed while the focusable list is empty, focus parks on the panel container (`panel.focus()`) instead of escaping to the browser's default tab order, until a real focusable element exists again. Added in a fix round after the task-level review caught the original design missing this case.

## Testing / verification

No new `scripts/check-*.mts` script — this is pure DOM/keyboard-interaction behavior with no matching, parsing, or data-shape logic to assert against, and this repo has no browser-testing framework to add one (out of scope, per above).

Verification is otherwise unusually constrained for this specific feature: the chat assistant renders `null` entirely when signed out (`if (!userId) return null;`), so unlike every other UI fix this session, there is no partial/anonymous view to check — manual verification requires a real signed-in @queensu.ca account, which is not available in this development environment. Standard `npm run build` / `npm run lint` / `git diff --check` confirm the code compiles and lints cleanly, but the actual keyboard behavior (focus lands on the input, Tab cycles correctly, Escape closes and restores focus, screen reader announces new replies) needs a manual pass by someone with real credentials: open the assistant, confirm focus starts on the input, Tab through to the send button and confirm it wraps back to the input (not out into the page), send a message, confirm Escape closes the panel and returns focus to the launcher button.
