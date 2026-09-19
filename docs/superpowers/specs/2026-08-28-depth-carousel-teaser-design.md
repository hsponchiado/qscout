# Depth carousel for the scholarship teaser

## Problem

`ScholarshipTeaser.tsx`'s current carousel (built in the earlier teaser feature) is a flat, single-card-at-a-time layout with hand-rolled drag/keyboard/arrow/dot logic. The user wants a more visually distinctive 3D-stacked carousel instead — specifically [reactbits.dev's Depth Carousel](https://reactbits.dev/components/depth-carousel), which shows the focused card in front with several receding, tilted, blurred cards stacked behind it.

## Scope

**In scope:**
- Port reactbits' `DepthCarousel` component into this repo as a new, generic, reusable component (not scholarship-specific) — `app/components/DepthCarousel.tsx` + `DepthCarousel.module.css`.
- Re-skin its default dark-demo styling to this app's existing `--qc-*` theme tokens (same tokens `ScholarshipTeaser.module.css` already uses) so it looks like a continuation of the same screen, not an imported widget.
- Update `ScholarshipTeaser.tsx` to render scholarship card content (badge, title, blurb, value) inside `DepthCarousel` instead of the current flat one-card view, using the same `TeaserCard[]` data from `app/lib/teaser-cards.ts` (unchanged — this task touches presentation only, not data).
- Remove `ScholarshipTeaser.tsx`'s own hand-rolled drag/keyboard/arrow/dot carousel logic entirely, since `DepthCarousel` already provides all of that (and more: mouse wheel support it didn't have before).

**Out of scope:**
- Any change to `app/lib/teaser-cards.ts` (data selection/shape) — untouched.
- Any change to the CTA/"Sign in" buttons below the carousel, or the page-level wiring in `app/page.tsx`/`AuthScreen.tsx` — untouched.
- Autoplay — stays off, matching the existing "browse at your own pace" intent (no forced rotation while someone is reading a card).
- Using `DepthCarousel` anywhere else in the app yet — it's built generic/reusable for the future, but this task only wires it into the teaser.

## Design

### Component API

`app/components/DepthCarousel.tsx` (ported from reactbits, adapted for generic content instead of images):

```ts
type DepthCarouselProps<T> = {
  items: T[];
  renderItem: (item: T, index: number) => React.ReactNode;
  cardWidth?: number;
  cardHeight?: number;
  visibleCards?: number;
  depth?: number;
  spread?: number;
  tilt?: number;
  onChange?: (index: number, item: T) => void;
};
```

The upstream component's `image`/`alt`-per-item shape is replaced with a generic `renderItem` render-prop — each card's `.depth-carousel__card` div renders whatever `renderItem(item, index)` returns instead of an `<img>`. All of the upstream positioning math (3D transform, opacity falloff, blur, z-index based on distance from the focused card), gsap-tweened focus transitions, pointer-drag, mouse-wheel, keyboard arrow, and dot/arrow controls are kept as-is — none of that logic references images, it only ever operates on the card `<div>` itself. `tint`/`falloff`/`blur` (the depth-dimming overlay on receding cards) are kept as configurable but given this app's own default instead of the demo's `#05060a`.

`prefers-reduced-motion: reduce` handling is already built into the ported source (it zeroes the gsap tween duration) — kept as-is, no changes needed there.

### Styling

New `DepthCarousel.module.css`, adapted from the reactbits source CSS 1:1 for layout/positioning (that math is proven and shouldn't be touched), with only the visual skin replaced:
- Card background/border/shadow: reuse `--qc-179`/`--qc-180`/`--qc-174` (the same tokens `ScholarshipTeaser.module.css`'s current `.cardFace` already uses), not the demo's `#0b0d12`.
- Arrow buttons: reuse `--qc-179`/`--qc-180`/`--qc-72` (matching the existing `.arrow` style), not the demo's translucent white-on-dark.
- Dots: reuse `--qc-180` (inactive) / `--qc-72` (active) — matching the existing `.dot`/`.dotActive` colors exactly.
- Focus ring: reuse `--qc-182` (matching `ScholarshipTeaser.module.css`'s existing focus-visible treatment), not the demo's flat white outline.

### Card content

Each card (`renderItem`) renders the same content `ScholarshipTeaser.tsx` renders today: the "Queen's financial aid listing" badge (Sparkles icon), the award title, the blurb, and the value badge when present. Card height is fixed (per the component's existing model — every card is the same box size, only its position/rotation/blur differ), sized generously enough for the longest realistic static-award blurb, with a `-webkit-line-clamp: 3` (or similar) on the blurb paragraph so an unusually long one truncates cleanly with an ellipsis instead of overflowing the fixed-height card.

### `ScholarshipTeaser.tsx` changes

Remove: `index`/`dragOffset` state, `dragStartX` ref, `prefersReducedMotion` state/effect, `goTo`/`onPointerDown`/`onPointerMove`/`endDrag`/`onKeyDown` handlers, and the hand-rolled `.carousel`/`.arrow`/`.cardFace`/`.dots` JSX block.

Replace with:
```tsx
<DepthCarousel
  items={cards}
  renderItem={(card) => (
    <>
      <span className={styles.cardBadge}><Sparkles size={14} />Queen's financial aid listing</span>
      <h2>{card.title}</h2>
      <p>{card.blurb}</p>
      {card.value && <span className={styles.cardValue}>{card.value}</span>}
    </>
  )}
/>
```

The `cards`/`setCards` state (from `pickRandomTeaserCards`/`buildTeaserCards`) and the `/api/scholarships` fetch effect are unchanged — `DepthCarousel` just receives whatever `cards` currently holds, same as the old carousel did.

## Edge cases

- **Fewer than `visibleCards` items** (e.g. only the 6 static awards if the live fetch fails): the upstream component already handles a short item list correctly (it's designed around an arbitrary `count`, not a fixed 7) — no extra handling needed.
- **A single card** (shouldn't happen given the data helper always returns at least the 6 static ones, but defensively): the upstream component already disables arrows/dots when `count <= 1`.
- **Very long blurb text:** handled by the line-clamp described above.

## Testing

Same as the original teaser feature: no new `scripts/check-*.mts` (this is presentation/interaction logic, not new data-shaping logic — `app/lib/teaser-cards.ts` is untouched). `npm run build` / `npm run lint` / `git diff --check` confirm it compiles and lints cleanly. Manual verification (documented in the plan) covers: drag, arrow, dot, keyboard, and mouse-wheel navigation all move the carousel; the CTA and sign-in buttons still work exactly as before; `prefers-reduced-motion: reduce` disables the animation; a card with a long blurb truncates instead of breaking the layout; and the visual re-skin actually uses the app's theme tokens in both light and dark mode (this app's `--qc-*` tokens are theme-aware — verify the carousel isn't accidentally hardcoding a color that only looks right in one theme).
