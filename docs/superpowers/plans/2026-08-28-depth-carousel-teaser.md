# Depth Carousel Teaser Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `ScholarshipTeaser.tsx`'s flat, single-card-at-a-time carousel with a 3D-stacked "depth carousel" (ported from reactbits.dev), showing the same scholarship card content (badge/title/blurb/value) instead of images.

**Architecture:** A new generic, reusable `DepthCarousel` component (gsap-driven 3D positioning, drag/wheel/keyboard/dot/arrow navigation — ported from the reactbits source with a `renderItem` render-prop replacing its image-only content model) replaces `ScholarshipTeaser.tsx`'s hand-rolled carousel entirely. `ScholarshipTeaser.tsx` keeps its existing data-fetching/selection logic unchanged and only changes how that data is displayed.

**Tech Stack:** Next.js App Router, React 19, TypeScript, gsap (already an installed dependency, used by `CardNav.tsx`). No new dependencies.

## Global Constraints

- No new dependency (spec: Approach) — built on the already-installed `gsap`.
- `DepthCarousel` must stay generic/scholarship-agnostic (spec: Approach) — no scholarship-specific styling, copy, or types inside `DepthCarousel.tsx`/`.module.css`; all of that lives in `ScholarshipTeaser.tsx`/`.module.css`.
- Re-skin using this app's existing `--qc-*` theme tokens, not the reactbits demo's hardcoded colors (spec: Styling).
- No autoplay (spec: Scope) — matches the existing "browse at your own pace" intent.
- `app/lib/teaser-cards.ts` and the `/api/scholarships` fetch logic in `ScholarshipTeaser.tsx` are unchanged (spec: Scope) — this plan touches presentation only.
- `prefers-reduced-motion: reduce` must still disable the carousel's animation (spec: Design).

---

## Task 1: `DepthCarousel` component

**Files:**
- Create: `app/components/DepthCarousel.tsx`
- Create: `app/components/DepthCarousel.module.css`

**Interfaces:**
- Produces: `export function DepthCarousel<T>(props: DepthCarouselProps<T>)` where
  ```ts
  type DepthCarouselProps<T> = {
    items: T[];
    renderItem: (item: T, index: number) => ReactNode;
    cardWidth?: number;
    cardHeight?: number;
    radius?: number;
    depth?: number;
    spread?: number;
    tilt?: number;
    tiltDirection?: "left" | "right";
    perspective?: number;
    visibleCards?: number;
    falloff?: number;
    blur?: number;
    duration?: number;
    ease?: string;
    loop?: boolean;
    showControls?: boolean;
    showIndicators?: boolean;
    ariaLabel?: string;
    onChange?: (index: number, item: T) => void;
  };
  ```
  Task 2 imports `DepthCarousel` and passes `items={cards}` (a `TeaserCard[]`) and a `renderItem` that returns the scholarship card markup.

- [ ] **Step 1: Create the CSS module**

Create `app/components/DepthCarousel.module.css`:

```css
.depthCarousel{position:relative;width:100%;height:100%;min-height:320px;display:flex;align-items:center;justify-content:center;perspective:var(--dc-perspective,1400px);perspective-origin:50% 50%;touch-action:pan-y;outline:none;user-select:none;-webkit-user-select:none;cursor:grab}
.depthCarousel:active{cursor:grabbing}
.depthCarousel:focus-visible{outline:2px solid var(--qc-72);outline-offset:4px;border-radius:12px}
.stage{position:absolute;inset:0;transform-style:preserve-3d}
.card{position:absolute;top:50%;left:50%;transform-origin:center center;overflow:hidden;background:var(--qc-179);border:1px solid var(--qc-180);box-shadow:0 30px 60px -20px var(--qc-174),0 8px 20px -10px var(--qc-174);will-change:transform,opacity,filter;cursor:pointer;transform:translate(-50%,-50%)}
.cardContent{display:grid;gap:10px;height:100%;padding:22px}
.tint{position:absolute;inset:0;opacity:0;pointer-events:none;mix-blend-mode:multiply;background:var(--qc-157)}
.arrow{position:absolute;top:50%;transform:translateY(-50%);z-index:3000;width:42px;height:42px;display:grid;place-items:center;border:1px solid var(--qc-180);border-radius:999px;background:var(--qc-179);color:var(--qc-72);cursor:pointer;transition:background .2s ease,border-color .2s ease,transform .2s ease}
.arrow:hover{background:var(--qc-199)}
.arrow:active{transform:translateY(-50%) scale(.94)}
.arrowPrev{left:16px}
.arrowNext{right:16px}
.dots{position:absolute;bottom:16px;left:50%;transform:translateX(-50%);z-index:3000;display:flex;gap:8px;padding:8px 12px;border-radius:999px;background:var(--qc-179)}
.dot,.dotActive{width:7px;height:7px;padding:0;border:0;border-radius:999px;background:var(--qc-180);cursor:pointer;transition:width .25s ease,background .25s ease}
.dotActive{width:20px;background:var(--qc-72)}
@media(prefers-reduced-motion:reduce){.card{will-change:auto}.arrow,.dot,.dotActive{transition:none}}
```

This is the reactbits source CSS with the positioning/layout rules kept as-is and only the visual skin replaced with this app's `--qc-*` tokens: `--qc-179`/`--qc-180`/`--qc-174` (card surface/border/shadow, matching `AuthScreen.module.css`'s and the current `ScholarshipTeaser.module.css`'s card styling), `--qc-72` (brand blue, arrows/active dot), `--qc-199` (arrow hover), `--qc-157` (a theme-stable dark tone already used elsewhere in this app for a fixed-regardless-of-theme dark value — appropriate for a multiply-blend depth-dimming overlay, which should always darken regardless of light/dark mode).

- [ ] **Step 2: Create the component**

Create `app/components/DepthCarousel.tsx`:

```tsx
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { gsap } from "gsap";
import styles from "./DepthCarousel.module.css";

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

type DepthCarouselProps<T> = {
  items: T[];
  renderItem: (item: T, index: number) => ReactNode;
  cardWidth?: number;
  cardHeight?: number;
  radius?: number;
  depth?: number;
  spread?: number;
  tilt?: number;
  tiltDirection?: "left" | "right";
  perspective?: number;
  visibleCards?: number;
  falloff?: number;
  blur?: number;
  duration?: number;
  ease?: string;
  loop?: boolean;
  showControls?: boolean;
  showIndicators?: boolean;
  ariaLabel?: string;
  onChange?: (index: number, item: T) => void;
};

type Config = {
  count: number;
  depth: number;
  spread: number;
  tilt: number;
  tiltDirection: "left" | "right";
  visibleCards: number;
  falloff: number;
  blur: number;
  duration: number;
  ease: string;
  loop: boolean;
  cardWidth: number;
};

type DragState = { x: number; startPos: number; lastX: number; lastT: number; v: number; moved: boolean; id: number };

export function DepthCarousel<T>({
  items,
  renderItem,
  cardWidth = 300,
  cardHeight = 380,
  radius = 18,
  depth = 220,
  spread = 90,
  tilt = 22,
  tiltDirection = "right",
  perspective = 1400,
  visibleCards = 4,
  falloff = 0.2,
  blur = 6,
  duration = 700,
  ease = "power3.out",
  loop = true,
  showControls = true,
  showIndicators = true,
  ariaLabel = "Carousel",
  onChange,
}: DepthCarouselProps<T>) {
  const count = items.length;

  const rootRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const overlayRefs = useRef<(HTMLDivElement | null)[]>([]);

  const posRef = useRef(0);
  const focusRef = useRef(0);
  const tweenRef = useRef<gsap.core.Tween | null>(null);
  const scaleRef = useRef(1);
  const cfgRef = useRef<Config>({ count, depth, spread, tilt, tiltDirection, visibleCards, falloff, blur, duration, ease, loop, cardWidth });
  const onChangeRef = useRef(onChange);

  const dragRef = useRef<DragState | null>(null);
  const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reducedRef = useRef(false);

  const [active, setActive] = useState(0);

  onChangeRef.current = onChange;
  cfgRef.current = { count, depth, spread, tilt, tiltDirection, visibleCards, falloff, blur, duration, ease, loop, cardWidth };

  const layout = useCallback((pos: number) => {
    const cfg = cfgRef.current;
    const n = cfg.count;
    if (!n) return;
    const dir = cfg.tiltDirection === "left" ? -1 : 1;
    const sc = scaleRef.current;

    for (let i = 0; i < n; i++) {
      const el = cardRefs.current[i];
      if (!el) continue;

      let d = i - pos;
      if (cfg.loop && n > 1) {
        d = ((d % n) + n) % n;
        if (d > n / 2) d -= n;
      }

      const back = Math.max(0, d);
      const az = Math.abs(d);
      const shown = az <= cfg.visibleCards + 0.5;

      const tz = -cfg.depth * d;
      const tx = dir * cfg.spread * d;
      const ry = dir * cfg.tilt * clamp(d, 0, 1);

      let opacity = d < 0 ? Math.max(0, 1 + d) : 1;
      if (!shown) opacity = 0;

      const brightness = Math.max(0.15, 1 - back * cfg.falloff);
      const blurPx = cfg.blur > 0 ? Math.min(cfg.blur, (back / Math.max(1, cfg.visibleCards)) * cfg.blur) : 0;
      const zi = Math.round(2000 - d * 20);

      el.style.transform = `translate(-50%, -50%) scale(${sc}) translateX(${tx.toFixed(2)}px) translateZ(${tz.toFixed(2)}px) rotateY(${ry.toFixed(3)}deg)`;
      el.style.opacity = opacity.toFixed(3);
      el.style.filter = `brightness(${brightness.toFixed(3)}) blur(${blurPx.toFixed(2)}px)`;
      el.style.zIndex = String(zi);
      el.style.pointerEvents = shown && opacity > 0.05 ? "auto" : "none";

      const ov = overlayRefs.current[i];
      if (ov) ov.style.opacity = clamp(back * cfg.falloff * 1.25, 0, 0.86).toFixed(3);
    }
  }, []);

  const notify = useCallback(
    (idx: number) => {
      setActive(idx);
      onChangeRef.current?.(idx, items[idx]);
    },
    [items]
  );

  const tweenTo = useCallback(
    (target: number, animate: boolean) => {
      tweenRef.current?.kill();
      const cfg = cfgRef.current;
      const proxy = { p: posRef.current };
      const dur = animate && !reducedRef.current ? cfg.duration / 1000 : 0;
      tweenRef.current = gsap.to(proxy, {
        p: target,
        duration: dur,
        ease: cfg.ease,
        onUpdate: () => {
          posRef.current = proxy.p;
          layout(proxy.p);
        },
        onComplete: () => {
          const n = cfg.count;
          if (n > 0) posRef.current = ((posRef.current % n) + n) % n;
          layout(posRef.current);
        },
      });
    },
    [layout]
  );

  const setFocus = useCallback(
    (rawIndex: number, animate = true) => {
      const cfg = cfgRef.current;
      const n = cfg.count;
      if (!n) return;
      const idx = cfg.loop ? ((rawIndex % n) + n) % n : clamp(rawIndex, 0, n - 1);
      let delta = idx - posRef.current;
      if (cfg.loop && n > 1) {
        delta = ((delta % n) + n) % n;
        if (delta > n / 2) delta -= n;
      }
      tweenTo(posRef.current + delta, animate);
      if (idx !== focusRef.current) {
        focusRef.current = idx;
        notify(idx);
      }
    },
    [tweenTo, notify]
  );

  const navigateBy = useCallback((step: number) => setFocus(focusRef.current + step, true), [setFocus]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      const cfg = cfgRef.current;
      const needed = cfg.cardWidth + Math.abs(cfg.spread) * 2 + 120;
      scaleRef.current = clamp(w / needed, 0.4, 1);
      layout(posRef.current);
    });
    ro.observe(root);
    return () => ro.disconnect();
  }, [layout]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const cfg = cfgRef.current;
      if (cfg.count < 2) return;
      e.preventDefault();
      tweenRef.current?.kill();
      const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const delta = e.deltaMode === 1 ? raw * 24 : raw;
      const step = clamp(delta / (cfg.cardWidth * 0.9), -0.6, 0.6);
      posRef.current += step;
      layout(posRef.current);
      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = setTimeout(() => setFocus(Math.round(posRef.current), true), 130);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current);
    };
  }, [layout, setFocus]);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const cfg = cfgRef.current;
    if (cfg.count < 2) return;
    tweenRef.current?.kill();
    dragRef.current = { x: e.clientX, startPos: posRef.current, lastX: e.clientX, lastT: performance.now(), v: 0, moved: false, id: e.pointerId };
  }, []);

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      const cfg = cfgRef.current;
      const stepPx = Math.max(cfg.cardWidth * 0.55 * scaleRef.current, 40);
      const dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 4) {
        drag.moved = true;
        rootRef.current?.setPointerCapture(drag.id);
      }
      if (!drag.moved) return;
      const now = performance.now();
      const dt = Math.max(now - drag.lastT, 1);
      drag.v = (e.clientX - drag.lastX) / dt;
      drag.lastX = e.clientX;
      drag.lastT = now;
      posRef.current = drag.startPos - dx / stepPx;
      layout(posRef.current);
    },
    [layout]
  );

  const onPointerEnd = useCallback(() => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (!drag.moved) return;
    const cfg = cfgRef.current;
    const stepPx = Math.max(cfg.cardWidth * 0.55 * scaleRef.current, 40);
    const projected = posRef.current - (drag.v * 180) / stepPx;
    setFocus(Math.round(projected), true);
  }, [setFocus]);

  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        navigateBy(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        navigateBy(1);
      }
    },
    [navigateBy]
  );

  const onCardClick = useCallback(
    (index: number) => {
      if (dragRef.current?.moved) return;
      setFocus(index, true);
    },
    [setFocus]
  );

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedRef.current = query.matches;
    const update = () => {
      reducedRef.current = query.matches;
    };
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    layout(posRef.current);
  }, [layout, depth, spread, tilt, tiltDirection, visibleCards, falloff, blur, cardWidth, cardHeight, radius, count]);

  useEffect(
    () => () => {
      tweenRef.current?.kill();
      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current);
    },
    []
  );

  if (count === 0) return null;

  return (
    <div
      ref={rootRef}
      className={styles.depthCarousel}
      style={{ "--dc-perspective": `${perspective}px` } as CSSProperties}
      role="group"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      aria-live="polite"
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown}
    >
      <div className={styles.stage}>
        {items.map((item, i) => (
          <div
            key={i}
            className={styles.card}
            ref={(el) => {
              cardRefs.current[i] = el;
            }}
            style={{ width: cardWidth, height: cardHeight, borderRadius: radius }}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}`}
            aria-hidden={active !== i}
            onClick={() => onCardClick(i)}
          >
            <div className={styles.cardContent}>{renderItem(item, i)}</div>
            <span
              className={styles.tint}
              ref={(el) => {
                overlayRefs.current[i] = el;
              }}
            />
          </div>
        ))}
      </div>

      {showControls && count > 1 && (
        <>
          <button type="button" className={`${styles.arrow} ${styles.arrowPrev}`} aria-label="Previous slide" onClick={() => navigateBy(-1)}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" className={`${styles.arrow} ${styles.arrowNext}`} aria-label="Next slide" onClick={() => navigateBy(1)}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </>
      )}

      {showIndicators && count > 1 && (
        <div className={styles.dots} role="tablist" aria-label="Slides">
          {items.map((_, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={active === i}
              aria-label={`Go to slide ${i + 1}`}
              className={active === i ? styles.dotActive : styles.dot}
              onClick={() => setFocus(i, true)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
```

Note on `gsap` import style: this repo imports it as `import { gsap } from "gsap";` (named import, see `app/components/CardNav.tsx`) — match that, not `import gsap from "gsap";`.

- [ ] **Step 3: Verify it compiles and lints**

Run: `npm run build`
Expected: build succeeds, no type errors. (The generic `DepthCarousel<T>` with no usage yet in the codebase should still type-check standalone — TypeScript checks generic function bodies independent of call sites.)

Run: `npm run lint`
Expected: no new errors or warnings for the two new files.

- [ ] **Step 4: Commit**

```bash
git add app/components/DepthCarousel.tsx app/components/DepthCarousel.module.css
git commit -m "feat: add generic DepthCarousel component"
```

---

## Task 2: Wire `DepthCarousel` into `ScholarshipTeaser`

**Files:**
- Modify: `app/components/ScholarshipTeaser.tsx` (replace entirely with the content below)
- Modify: `app/components/ScholarshipTeaser.module.css` (replace entirely with the content below)

**Interfaces:**
- Consumes: `DepthCarousel` from Task 1, with `items: TeaserCard[]` and a `renderItem` returning the scholarship card markup.

- [ ] **Step 1: Replace `app/components/ScholarshipTeaser.tsx`**

Replace the entire file with:

```tsx
"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import type { CatalogueAward } from "../lib/catalogue-matching";
import { scholarships as staticScholarships } from "../lib/scholarships-data";
import { buildTeaserCards, pickRandomTeaserCards, type TeaserCard } from "../lib/teaser-cards";
import { DepthCarousel } from "./DepthCarousel";
import Logo from "./Logo";
import styles from "./ScholarshipTeaser.module.css";

const CARD_COUNT = 7;

type ScholarshipTeaserProps = {
  onCreateAccount: () => void;
  onSignIn: () => void;
};

export function ScholarshipTeaser({ onCreateAccount, onSignIn }: ScholarshipTeaserProps) {
  const [cards, setCards] = useState<TeaserCard[]>(() =>
    pickRandomTeaserCards(buildTeaserCards(staticScholarships, []), CARD_COUNT)
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/scholarships")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { scholarships?: CatalogueAward[] } | null) => {
        if (cancelled || !data?.scholarships?.length) return;
        setCards(pickRandomTeaserCards(buildTeaserCards(staticScholarships, data.scholarships), CARD_COUNT));
      })
      .catch(() => {
        // Live catalogue unavailable -- keep showing the static-only cards already on screen.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (cards.length === 0) return null;

  return (
    <main className={styles.page}>
      <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>
      <section className={styles.card}>
        <div className={styles.brand}><Logo /></div>
        <p className={styles.eyebrow}>BUILT FOR QUEEN’S STUDENTS</p>
        <h1>See what’s out there.</h1>
        <p className={styles.intro}>A few of the scholarships and bursaries currently published for Queen’s students. Browse a few, then create an account to see which ones fit you.</p>

        <DepthCarousel
          items={cards}
          cardWidth={320}
          cardHeight={260}
          radius={16}
          depth={180}
          spread={70}
          tilt={16}
          visibleCards={3}
          falloff={0.22}
          blur={5}
          duration={650}
          ariaLabel="Sample scholarships"
          renderItem={(card) => (
            <>
              <span className={styles.cardBadge}><Sparkles size={14} />Queen’s financial aid listing</span>
              <h2 className={styles.cardTitle}>{card.title}</h2>
              <p className={styles.cardBlurb}>{card.blurb}</p>
              {card.value && <span className={styles.cardValue}>{card.value}</span>}
            </>
          )}
        />

        <button type="button" className={styles.submit} onClick={onCreateAccount}>
          Create an account to continue <ArrowRight size={17} />
        </button>
        <p className={styles.switch}>Already have an account? <button type="button" onClick={onSignIn}>Sign in</button></p>
      </section>
    </main>
  );
}
```

- [ ] **Step 2: Replace `app/components/ScholarshipTeaser.module.css`**

Replace the entire file with:

```css
.page{min-height:100vh;display:grid;place-items:center;padding:40px 20px;position:relative}
.card{width:min(560px,100%);background:var(--qc-173);backdrop-filter:blur(20px);border:1px solid var(--qc-158);border-radius:22px;box-shadow:0 24px 70px var(--qc-174);padding:36px;position:relative}
.brand{display:flex;align-items:center;gap:8px;color:var(--qc-72);font-family:Newsreader,serif;font-size:25px;font-weight:600}
.brand img{display:block;width:156px;height:44px;object-fit:contain;object-position:left center}
.eyebrow{color:var(--qc-175);font-size:10px;font-weight:700;letter-spacing:.12em;margin:36px 0 9px}
.card h1{color:var(--qc-176);font-family:Newsreader,serif;font-size:32px;letter-spacing:-1px;line-height:1.05;margin:0}
.intro{color:var(--qc-177);font-size:14px;line-height:1.5;margin:12px 0 24px}

.cardBadge{align-items:center;color:var(--qc-175);display:inline-flex;font-size:10px;font-weight:700;gap:6px;letter-spacing:.08em;text-transform:uppercase}
.cardTitle{color:var(--qc-176);font-family:Newsreader,serif;font-size:21px;letter-spacing:-.3px;margin:0}
.cardBlurb{color:var(--qc-177);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;font-size:13px;line-height:1.5;margin:0;overflow:hidden}
.cardValue{color:var(--qc-72);font-size:13px;font-weight:700}

.submit{align-items:center;background:var(--qc-72);border:0;border-radius:9px;color:var(--qc-11);cursor:pointer;display:flex;font:600 13px 'DM Sans',sans-serif;gap:7px;height:46px;justify-content:center;margin-top:24px;width:100%}
.submit:hover{background:var(--qc-184)}
.submit:active{transform:scale(.97)}
.switch{color:var(--qc-196);font-size:12px;margin:14px 0 0;text-align:center}
.switch button{background:transparent;border:0;color:var(--qc-72);cursor:pointer;font:700 12px 'DM Sans',sans-serif;padding:0}

@media(max-width:600px){
  .card{padding:26px 20px}
  .card h1{font-size:27px}
}
```

The removed rules (`.carousel`, `.arrow`, `.cardFace`, `.dots`, `.dot`/`.dotActive`, and the mobile `.cardFace` override) are superseded by `DepthCarousel.module.css`'s own `.arrow`/`.dots`/`.dot`/`.dotActive` — the carousel no longer needs its own responsive override since `DepthCarousel` auto-scales itself to its container width via `ResizeObserver` (see Task 1), rather than relying on a fixed mobile breakpoint.

- [ ] **Step 3: Verify it compiles and lints**

Run: `npm run build`
Expected: succeeds, no type errors.

Run: `npm run lint`
Expected: same 7 pre-existing warnings elsewhere in the repo, 0 new ones. (Confirm no leftover unused imports — `ArrowLeft` from `lucide-react` and the `KeyboardEvent`/`PointerEvent` react type imports are no longer used in this file and must not remain.)

- [ ] **Step 4: Manual verification**

Run `npm run dev`, open `/` signed out (or via `claude-in-chrome` if easier — this is plain DOM/CSS plus gsap-driven inline styles, not WebGL, so it should render and screenshot normally):

1. Confirm the carousel now shows multiple cards stacked with depth/tilt, not a single flat card.
2. Drag the front card left/right; confirm it advances/retreats through the stack smoothly.
3. Click the left/right arrow buttons; confirm they move focus one card at a time and loop around at the ends (this component loops by default, unlike the old one which stopped at the first/last card — call this out to your human partner as an intentional behavior change from the original teaser if it looks different than expected).
4. Click a dot; confirm it jumps directly to that card.
5. Click one of the visibly receding background cards directly; confirm it comes to focus.
6. Tab to the carousel and press the arrow keys; confirm keyboard navigation works.
7. Use the mouse wheel/trackpad over the carousel; confirm it scrubs through cards.
8. Resize the browser window narrower (or check on a small viewport); confirm the whole carousel scales down to fit rather than overflowing or clipping.
9. In devtools, enable "Emulate CSS prefers-reduced-motion: reduce", reload, and confirm card transitions become instant (no animated tween) while everything else still works.
10. Confirm a card with a long blurb (if any in the current random sample — reload a few times to see different cards) truncates with an ellipsis instead of overflowing its fixed-height box.
11. Click "Create an account to continue" and "Sign in"; confirm both still correctly switch `AuthScreen`'s mode exactly as before (this plan didn't touch that wiring, but confirm nothing broke).
12. Check both light and dark mode (the theme toggle); confirm the carousel's colors adapt correctly in both (or, for the depth-dimming tint specifically, confirm it still reads as a reasonable dark overlay in both themes — see Task 1's note on `--qc-157`).

- [ ] **Step 5: Commit**

```bash
git add app/components/ScholarshipTeaser.tsx app/components/ScholarshipTeaser.module.css
git commit -m "feat: swap the teaser's flat carousel for DepthCarousel"
```

---

## Task 3: Documentation and final verification

**Files:**
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: nothing new — this task only documents what Tasks 1-2 built.

- [ ] **Step 1: Update `CLAUDE.md`'s "Key files" table**

Add a new row next to the existing `ScholarshipTeaser.tsx` entry:

```markdown
| `app/components/DepthCarousel.tsx` | Generic, reusable 3D-stacked carousel (gsap-driven; drag/wheel/keyboard/dot/arrow navigation), ported from reactbits.dev's Depth Carousel with a `renderItem` render-prop replacing its image-only content model. Scholarship-agnostic by design — `ScholarshipTeaser.tsx` is its only current consumer but nothing in this file references scholarships |
```

- [ ] **Step 2: Update the `ScholarshipTeaser.tsx` row's description**

Find the existing row (added when the teaser feature first shipped):

```markdown
| `app/components/ScholarshipTeaser.tsx` | Signed-out landing screen shown before `AuthScreen`: a swipeable carousel of real, live/static scholarship samples (no personalization, no eligibility claims) ending in "Create an account to continue" / "Sign in" |
```

Change "a swipeable carousel" to "a `DepthCarousel` of":

```markdown
| `app/components/ScholarshipTeaser.tsx` | Signed-out landing screen shown before `AuthScreen`: a `DepthCarousel` of real, live/static scholarship samples (no personalization, no eligibility claims) ending in "Create an account to continue" / "Sign in" |
```

- [ ] **Step 3: Full verification pass**

Run: `npm run build`
Expected: succeeds.

Run: `npm run lint`
Expected: succeeds, same pre-existing warning count as before this feature (no new warnings).

Run: `git diff --check`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: document DepthCarousel in CLAUDE.md"
```
