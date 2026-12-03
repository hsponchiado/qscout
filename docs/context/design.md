# Visual design

Primary brand palette:

- Blue: `#11335D`
- Yellow: `#EEBD31`
- Red: `#9D1939`

The home page, `/scholarships` and `/settings` all share the same animated `grainient` wash (a global class in `app/globals.css`, rendered as `<div className="grainient" aria-hidden><i /><i /><i /><i /></div>`, fixed at `z-index:-2`) so the signed-in surfaces read as one product; it is theme-reactive, so text over it uses the normal `--qc-2`/`--qc-89` pair rather than a theme-independent light ink. `/eligibility` (`app/scholarship-check/page.tsx`, styled by `app/scholarship-check/eligibility.module.css`) uses the plain `--qc-1` page background with a faint, static radial wash of the three brand hexes above near the top (weaker in light theme), no outer card, and a two-column layout (questions → your assessment → next steps; aside with award facts and "From your profile") that collapses to one column with the aside sections as `<details>` under 900px. Its h1 uses Source Serif 4 via the shared `next/font/local` instance in `app/fonts.ts` (also used by the home greeting). Its "Back to scholarships" link uses `history.back()` when `/scholarships` opened it in-app (a `qscout-eligibility-return` sessionStorage `{from,to}` flag set on the list's eligibility links; a same-origin `/scholarships` referrer only supplies the link target), so the list's URL state and `?award=` panel survive; otherwise it links to the stored list URL or `/scholarships`. The flag is marked `seen` on its first read (kept in a ref across React's dev double effect), and `history.back()` is used only on that first matching read — a referrer only sets the link's href — so a reload, a Settings round-trip or a later visit to the same award links to the list instead of stepping back to an unrelated page (see Back link in `eligibility-page.md`). Preserve text contrast, readable card surfaces, and reduced-motion/accessibility behavior when changing animation.

Use the current QScout logo at `public/qscout-logo.png` for in-app branding (nav, cards) — it's a wide wordmark, too wide to work as a favicon. The browser-tab favicon is the separate square `public/qscout-icon.png` (a "qs" monogram with rounded corners baked into the PNG), set via `app/layout.tsx`'s metadata. Avoid Queen's trademarks or language that suggests official affiliation.

Current interface conventions:

- serif display headings paired with a clean sans-serif interface font;
- warm off-white cards over saturated animated backgrounds;
- rounded cards, pills, and controls;
- purple/indigo interaction accents for matcher actions;
- green for confirmed positive matches;
- amber for review states; and
- red only for errors, missing answers, or likely ineligibility inside the content UI.
