# Chat Assistant Accessibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the chat assistant panel `role="dialog"`, a focus trap, Escape-to-close with focus restoration, and `aria-live="polite"` on the message list — closing the accessibility gap documented in CLAUDE.md's known limitations.

**Architecture:** A single-file change to `app/components/ChatAssistant.tsx`: two new refs, four new/changed JSX attributes, and one new `useEffect` implementing a hand-rolled focus trap (native `<dialog>` was considered and rejected in the design spec — it would make the background page inert, which isn't the current, wanted behavior).

**Tech Stack:** React 19, plain DOM APIs (`KeyboardEvent`, `querySelectorAll`, `.focus()`) — no new dependency.

## Global Constraints

- No new dependency, no native `<dialog>` element — this is a plain `<div>` with manual ARIA and a manual focus trap.
- The background page must remain interactive while the chat panel is open (`aria-modal="false"`, not a true blocking modal).
- No visual/CSS changes — the panel's existing positioning, sizing, and styling are untouched.
- No new `scripts/check-*.mts` script — this repo has no browser/DOM testing framework, and this is pure keyboard-interaction behavior with no matching/parsing/data-shape logic to assert.

---

### Task 1: Add focus trap, Escape-to-close, and ARIA attributes to the chat panel

**Files:**
- Modify: `app/components/ChatAssistant.tsx`

**Interfaces:**
- Consumes: nothing new — uses the component's existing `open`/`setOpen` state.
- Produces: nothing consumed elsewhere — this is a self-contained, single-component change.

- [ ] **Step 1: Add the two new refs**

In `app/components/ChatAssistant.tsx`, find:

```tsx
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
```

Replace it with:

```tsx
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
```

- [ ] **Step 2: Add the focus-trap effect**

In the same file, find:

```tsx
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, sending]);

  if (!userId) return null;
```

Replace it with:

```tsx
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, sending]);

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

  if (!userId) return null;
```

This must be placed before the `if (!userId) return null;` early return — React requires every hook to run unconditionally on every render, and the component's three existing `useEffect` calls already follow this same rule.

- [ ] **Step 3: Attach the launcher ref and add the panel/messages ARIA attributes**

In the same file, find:

```tsx
    <button type="button" className={styles.launcher} onClick={() => setOpen((value) => !value)} aria-label={open ? "Close chat assistant" : "Open chat assistant"}>
      {open ? <X size={20} /> : <MessageCircle size={20} />}
    </button>
    {open && <div className={styles.panel}>
      <p className={styles.header}>QScout Assistant</p>
      <div className={styles.messages} ref={listRef}>
```

Replace it with:

```tsx
    <button type="button" className={styles.launcher} ref={launcherRef} onClick={() => setOpen((value) => !value)} aria-label={open ? "Close chat assistant" : "Open chat assistant"}>
      {open ? <X size={20} /> : <MessageCircle size={20} />}
    </button>
    {open && <div className={styles.panel} ref={panelRef} role="dialog" aria-modal="false" aria-label="QScout Assistant">
      <p className={styles.header}>QScout Assistant</p>
      <div className={styles.messages} ref={listRef} aria-live="polite">
```

- [ ] **Step 4: Verify**

Run:
```bash
npm run build
npm run lint
git diff --check
```

Expected: clean build, no new lint errors, no whitespace errors.

- [ ] **Step 5: Manual verification (documented limitation)**

The chat assistant renders nothing when signed out (`if (!userId) return null;`), and this development environment has no real @queensu.ca test account — so unlike other UI fixes, there is no partial/anonymous view to check here at all. Manual verification of the actual keyboard behavior needs to happen later, by someone with real credentials:

1. Sign in, open the chat assistant.
2. Confirm keyboard focus lands on the message input immediately (no need to click it first).
3. Press Tab repeatedly and confirm focus cycles: input → send button → back to input (never escaping into the rest of the page).
4. Press Shift+Tab from the input and confirm focus wraps to the send button (not out of the panel).
5. Send a message, wait for the reply, confirm a screen reader (or the browser's accessibility inspector) shows the message list region is `aria-live="polite"`.
6. Press Escape and confirm the panel closes and keyboard focus lands back on the launcher button (visually, a focus ring should appear on it).
7. Confirm clicking the launcher/X button to close still works exactly as before (unchanged).
8. Confirm the rest of the page (e.g. scrolling, clicking a scholarship card) still works normally while the chat panel is open — the background must stay interactive, not inert.

- [ ] **Step 6: Commit**

```bash
git add app/components/ChatAssistant.tsx
git commit -m "fix: add focus trap, Escape-to-close, and dialog ARIA to the chat assistant"
```
