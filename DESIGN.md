---
name: QScout
description: A glass-surfaced scholarship dashboard for Queen's students, lit in violet with the Queen's tricolor reserved for identity moments.
colors:
  primary: "#7c6cff"
  primary-deep: "#6f5ff2"
  queens-blue: "#2f6fd6"
  queens-blue-deep: "#11335d"
  queens-gold: "#eebd31"
  queens-crimson: "#ea5169"
  queens-crimson-deep: "#9d1939"
  success: "#3ecf7e"
  danger: "#ff6b6b"
  ink: "#0b0c10"
  paper: "#f8f8f6"
  text: "#eeece5"
  text-inverse: "#252525"
  text-muted: "#a7a29a"
  surface-glass: "rgba(255,255,255,0.035)"
  border-hairline: "rgba(255,255,255,0.09)"
typography:
  display:
    fontFamily: "Newsreader, Georgia, serif"
    fontSize: "34px"
    fontWeight: 600
    letterSpacing: "-1px"
  body:
    fontFamily: "'DM Sans', Arial, sans-serif"
    fontWeight: 400
  label:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "11px"
    fontWeight: 700
rounded:
  xs: "6px"
  sm: "9px"
  md: "10px"
  lg: "13px"
  xl: "18px"
  pill: "20px"
  circle: "50%"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "24px"
  xl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    padding: "11px 15px"
  button-primary-hover:
    backgroundColor: "{colors.primary-deep}"
  card-glass:
    backgroundColor: "{colors.surface-glass}"
    rounded: "{rounded.lg}"
    padding: "21px"
---

# Design System: QScout

## Overview

**Creative North Star: "The Registrar's Glass Ledger"**

QScout is a modern records desk rendered in glass: a violet-lit interface for the daily work of finding and tracking scholarships, with the Queen's tricolor held in reserve for the moments that carry institutional weight. The everyday surface — sidebar, cards, buttons, focus states — runs on Ledger Violet, a calm, confident indigo that reads as software, not spirit-wear. Blue, gold, and crimson step forward only where QScout is asserting identity: the animated CardNav's three brand blocks, the full-bleed Silk and WebThreads shader backgrounds on `/scholarships`, `/scholarship-check`, and `/why-qscout`, and the hero gradients on standalone pages. The voice throughout is composed and trustworthy, quietly confident, academic-but-warm: this is a tool students hand real financial-aid decisions to, and it never oversells a match.

Every surface is frosted glass: backdrop-blur over a near-black (dark) or near-white (light) canvas, with a drifting grain-and-blob "grainient" wash underneath the dashboard and animated GLSL Silk/WebThreads fields under the standalone pages. Depth comes from blur and translucency, not heavy shadow. Display type is a serif (Newsreader) reserved for headlines, stat numbers, and the wordmark; everything functional runs in DM Sans.

**Key Characteristics:**
- Ledger Violet is the only color allowed to mean "act here" (buttons, active nav, focus rings, save toggles).
- The Queen's tricolor (blue/gold/crimson) is identity, not UI chrome — it never colors a functional control.
- Frosted-glass cards and panels over a dark near-black or light near-white canvas; blur is the primary depth cue.
- Serif display type (Newsreader) for headlines and numbers; DM Sans for everything else.
- Ambient motion (drifting blob gradient, GLSL silk/thread shaders) instead of static hero imagery.

## Colors

Two accent families, deliberately kept apart: Ledger Violet for interaction, the Queen's Tricolor for identity.

### Primary
- **Ledger Violet** (`#7c6cff` dark / `#4035c7` light): the only interactive accent — primary buttons, active sidebar item, selected filter chips, focus rings, the save-toggle star. Its hover/pressed state deepens to `#6f5ff2` (dark) / `#342bad` (light).

### Secondary
- **Queen's Gold** (`#eebd31`): the "needs review" status color, the "My progress" nav card, category badges, and one stop of the Queen's Tricolor. Reads as attention without alarm.

### Tertiary
- **Queen's Blue** (`#2f6fd6` dark hero gradient / `#11335d` literal brand blocks and light theme) and **Queen's Crimson** (`#ea5169` dark hero gradient / `#9d1939` literal brand blocks and light theme): the other two-thirds of the Queen's Tricolor. `#11335d` and `#9d1939` are fixed, theme-independent values baked directly into the CardNav's "Scholarships" and "Your profile" blocks and the Silk shader color — they do not shift with light/dark mode, because they are the university's colors, not the app's theme.
### Neutral
- **Ink** (`#0b0c10`): the dark-mode canvas.
- **Paper** (`#f8f8f6`): the light-mode canvas.
- **Text** (`#eeece5` dark / `#252525` light): primary body and heading text.
- **Muted Warm Grey** (`#a7a29a` dark / `#706d67`–`#716d66` light): secondary text — descriptions, metadata, timestamps. The light-mode family was darkened from an earlier `#77736d`–`#817c75` range to clear WCAG AA (4.5:1); dark mode was already 7:1+ and unchanged.
- **Glass Surface** (`rgba(255,255,255,.035)` dark / `#faf9f6` light): the fill behind every card, panel, and popover.
- **Hairline Border** (`rgba(255,255,255,.09)` dark / `#eeece9` light): dividers and card borders.

### Named Rules
**The Two-Palette Rule.** Ledger Violet answers "what can I click"; the Queen's Tricolor answers "whose product is this." A functional control (button, input, active state, badge) never borrows a Tricolor hue, and a brand moment (nav card, hero gradient, shader background) never borrows violet.

## Typography

**Display Font:** Newsreader (serif), with Georgia fallback.
**Body Font:** DM Sans, with Arial fallback.
**Label/Mono Font:** `ui-monospace, SFMono-Regular, Menlo, monospace`, for evidence codes and requirement numbers.

**Character:** A restrained editorial serif for moments that should feel considered (headlines, the QScout wordmark, dashboard stat numbers) paired with a plain, efficient grotesque for the actual work of scanning and deciding.

### Hierarchy
- **Display** (600, 34px dashboard / up to 46–49px standalone-page heroes, -1px letter-spacing, Newsreader): page headlines and the wordmark.
- **Title** (700, 17–22px, DM Sans): section headings, card titles, modal headings.
- **Stat** (700, 22px, Newsreader): the large numbers in the scholarship-summary tiles.
- **Body** (400–500, 12–15px, DM Sans): descriptions, form labels, card copy.
- **Label** (700, 10–11px, uppercase, 0.04–0.1em letter-spacing, DM Sans or mono for codes): eyebrows, type tags, requirement badges.

### Named Rules
**The Serif-for-Weight Rule.** Newsreader appears only where a number or headline needs to feel considered — never in body copy, buttons, or form controls.

## Layout

The signed-in dashboard uses a fixed 260px sidebar plus a `min(900px, 100% - 260px)` content column, padded 55px 60px 80px. Standalone pages (`/settings`, `/scholarship-check`, `/why-qscout`, the scholarship detail route) drop the sidebar for a centered column (`max-width: 760–820px`) under a full-bleed animated hero. The scholarship match grid is genuinely responsive by density, not just breakpoint: 1 column under 620px, 2 under 900px, 3 by default, 4 above 1400px, 5 above 1800px. The sidebar collapses entirely at 760px in favor of the floating CardNav. Spacing is loose and intuitive rather than a strict 8pt grid — card padding runs 13–21px, section gaps 16–24px.

## Elevation & Depth

QScout is a glass system: every panel, card, popover, and the sidebar itself sit on `backdrop-filter: blur()` (8–18px) over a translucent fill, not on opaque surfaces with drop shadows doing the work. Shadows are ambient, not structural — soft, low-opacity (`rgba(0,0,0,.3–.55)` dark), used to lift a hovered card or a popover off the canvas, never to imply a hard edge or a stacked z-height. Depth comes from blur and layering, not shadow size.

### Shadow Vocabulary
- **Ambient card shadow** (`0 8px 26px rgba(0,0,0,.35)` dark / `rgba(78,67,116,.08)` light): resting state under opportunity/scholarship cards.
- **Hover lift** (`0 12px 30px rgba(0,0,0,.45)` dark): cards and popovers on hover, paired with a 1–2px translateY.
- **Panel shadow** (`0 20px 48px rgba(0,0,0,.55)` dark): settings/scholarship-check/why-qscout hero cards — the deepest shadow in the system, reserved for the single dominant card per standalone page.

### Named Rules
**The Blur-First Rule.** If a surface needs to look "above" the canvas, reach for backdrop-blur before reaching for shadow. Shadow only adds the final 10%.

## Shapes

Corners are consistently soft and small: 6–9px on controls and buttons, 10–13px on cards, up to 18px on hero panels — never sharp, never heavily rounded into a bubble shape except pills and circles. Pills (filter chips, status badges) use 18–20px radius or full stadium shape; avatars, the brand mark, and the theme toggle are true circles (`50%`). Borders are hairline (1px) and translucent, doing the edge-definition work that a heavier border or shadow would do in a non-glass system.

## Components

### Buttons
- **Shape:** 8–9px radius, restrained and precise — no oversized touch targets, no heavy shadow on rest.
- **Primary:** Ledger Violet background, white text, 11–15px vertical/horizontal padding (e.g. `11px 15px`); deepens to `#6f5ff2` on hover, sometimes paired with a soft violet glow shadow.
- **Ghost:** transparent background; hover adds a faint tinted fill, never a shadow.

### Chips
- **Style:** pill-shaped (18px radius), hairline border, translucent fill; selected state fills solid Ledger Violet with white text.

### Cards / Containers
- **Corner Style:** 10–13px standard, up to 18px on hero panels.
- **Background:** glass surface fill (`rgba(255,255,255,.035)` dark), never fully opaque.
- **Shadow Strategy:** ambient card shadow at rest, hover lift on interaction (see Elevation).
- **Border:** 1px hairline, brightens slightly on hover.
- **Internal Padding:** 13–28px depending on card density.

### Inputs / Fields
- **Style:** translucent fill, hairline border, 8px radius, DM Sans 12–13px.
- **Focus:** border shifts to a brighter violet plus a soft violet outline glow (`0 0 0 3px rgba(124,108,255,.22)`), never a hard outline alone.
- **Error / Unanswered:** background and border shift to the danger rose family, text becomes the danger color.

### Navigation
- **Sidebar:** fixed, translucent-blur panel; nav items are DM Sans 14px/500, active item gets a violet-tinted pill background and violet text.
- **CardNav (mobile/floating):** a glass pill bar that expands via GSAP into three literal Queen's Tricolor blocks (blue/gold/crimson), one per nav section — the single place in the product where the Tricolor is the interactive surface itself, by deliberate exception to the Two-Palette Rule.

### Status Badges (signature component)
Three-state semantic badges recur everywhere a scholarship is scored: **Strong Match** (green fill/text), **Needs Review** (Queen's Gold fill/text), **Not Eligible** (rose/danger fill/text). Always paired with an icon and a one-line reason string quoting the published requirement.

## Do's and Don'ts

### Do:
- **Do** keep Ledger Violet as the sole "you can act here" signal — buttons, active states, focus rings, save toggles.
- **Do** reserve the Queen's Tricolor for identity moments: the CardNav blocks, hero gradients, and shader backgrounds.
- **Do** build every new panel on blur-plus-translucency before reaching for a solid fill or a heavy shadow.
- **Do** set headline and stat numbers in Newsreader; keep every functional string in DM Sans.
- **Do** pair every status badge (match/review/not-eligible) with the quoted published-requirement reason line — the visual system exists to make that evidence legible, not to hide it behind a color.
- **Do** gate any animated or shader-driven element behind `prefers-reduced-motion` — Silk/WebThreads canvases, the CardNav expand, and the chat typing dots all have a static/instant fallback; new motion needs one too.
- **Do** reach for the `--radius-xs/sm/md/lg/xl/pill/circle` custom properties (defined in `theme.css`) on new shared/global rules rather than a new literal; the bulk of existing per-page CSS still predates these tokens and hasn't been migrated yet — treat that as known debt, not a pattern to copy.

### Don't:
- **Don't** apply a Queen's Tricolor hue to a button, input, or any control that performs an action.
- **Don't** introduce a hard drop shadow or opaque card fill; glass is the system, not an accent.
- **Don't** set body copy, form labels, or buttons in Newsreader — it is a display-only face.
- **Don't** invent a fourth core accent color; violet, gold, blue, and crimson already cover interaction plus identity.
