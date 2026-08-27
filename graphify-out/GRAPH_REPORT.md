# Graph Report - qscout  (2026-08-27)

## Corpus Check
- 100 files · ~220,213 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 657 nodes · 1189 edges · 36 communities (28 shown, 8 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 32 edges (avg confidence: 0.85)
- Token cost: 602,199 input · 0 output

## Community Hubs (Navigation)
- Catalogue Matching Engine
- Auth Screen & Navigation
- Checklist Matching Tests
- Chat Assistant
- Question Relevance Tests
- Project Dependencies
- Scholarship Scraper & Catalogue API
- TypeScript Build Config
- Deadline Reminder Tests
- Email Unsubscribe Flow
- Funding Amount Matching Tests
- Deadline Extraction Utilities
- Notification Emails Plans
- Silk & WebThreads Backgrounds
- Profile Nudge Emails
- Brand & Design System Docs
- Reminder Email Tests
- CLAUDE.md Product Docs
- Catalogue Design Plans
- Audits & Fixes Log
- Deadline Reminder Cron
- Logo Design Assets
- Profile Nudge Email Tests
- Saved Scholarships Feature
- Sign-up OTP Fix & Email
- ESLint Config
- RLS Coverage Check
- OTP Code Handlers
- Next.js Config
- Next.js Env Types
- Vercel Cron Config
- Google Search Console File
- QScout Favicon
- QScout Logo Asset
- README

## God Nodes (most connected - your core abstractions)
1. `ScholarshipMatchesPage()` - 21 edges
2. `getSupabaseClient()` - 20 edges
3. `CatalogueAward` - 17 edges
4. `catalogueChecklist()` - 16 edges
5. `getSupabaseAdminClient()` - 16 edges
6. `compilerOptions` - 15 edges
7. `findQuickWins()` - 14 edges
8. `CatalogueCard()` - 14 edges
9. `catalogueRelevance()` - 13 edges
10. `loadProfile()` - 13 edges

## Surprising Connections (you probably didn't know these)
- `Tricolor Gradient Bar (Email Header)` --semantically_similar_to--> `Queen's Tricolor (identity color system)`  [INFERRED] [semantically similar]
  docs/email-templates/confirm-signup.html → DESIGN.md
- `Profile-Completeness Nudges Plan` --references--> `GET()`  [EXTRACTED]
  docs/superpowers/plans/2026-08-19-profile-nudges.md → app/api/cron/profile-nudges/route.ts
- `Email Unsubscribe Link Plan` --references--> `GET()`  [EXTRACTED]
  docs/superpowers/plans/2026-08-23-email-unsubscribe-link.md → app/api/cron/profile-nudges/route.ts
- `Remove Exclusions Feature Plan` --references--> `GET()`  [EXTRACTED]
  docs/superpowers/plans/2026-08-24-remove-exclusions-field.md → app/api/cron/profile-nudges/route.ts
- `Email Unsubscribe Link Plan` --references--> `GET()`  [EXTRACTED]
  docs/superpowers/plans/2026-08-23-email-unsubscribe-link.md → app/api/unsubscribe/route.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Cron routes sharing CRON_SECRET bearer-auth pattern** — app_api_cron_deadline_reminders_route_get, app_api_cron_scrape_scholarships_route_get, app_api_cron_profile_nudges_route_get [INFERRED 0.85]
- **Opt-out notification Settings toggles sharing the same convention** — docs_superpowers_plans_2026_08_14_deadline_reminder_emails, docs_superpowers_plans_2026_08_19_profile_nudges, app_lib_profile_studentprofile, app_settings_page_settingspage [INFERRED 0.85]
- **Successive plans evolving catalogue-matching's signalRules/checklist engine** — app_lib_catalogue_matching_signalrules, docs_superpowers_plans_2026_08_18_match_score_checklist, docs_superpowers_plans_2026_08_20_question_relevance_regexes, docs_superpowers_plans_2026_08_21_eligibility_groups_multiselect, docs_superpowers_plans_2026_08_23_entering_year_matching_fix [INFERRED 0.85]
- **QScout periodic email notification pipeline (reminders, tracker integration, nudges, unsubscribe)** — docs_superpowers_specs_2026_08_14_deadline_reminder_emails_design, docs_superpowers_specs_2026_08_19_application_tracker_design, docs_superpowers_specs_2026_08_19_profile_nudges_design, docs_superpowers_specs_2026_08_23_email_unsubscribe_link_design [EXTRACTED 1.00]
- **Chat assistant feature evolution: grounding, in-app links, accessibility** — docs_superpowers_specs_2026_08_17_chat_assistant_design, docs_superpowers_specs_2026_08_18_chat_in_app_scholarship_links_design, docs_superpowers_specs_2026_08_24_chat_assistant_accessibility_design [EXTRACTED 1.00]
- **Catalogue-matching keyword/regex false-positive fix series** — docs_superpowers_specs_2026_08_20_question_relevance_regexes_design, docs_superpowers_specs_2026_08_21_eligibility_groups_multiselect_design, docs_superpowers_specs_2026_08_23_entering_year_matching_fix_design, docs_superpowers_specs_2026_08_24_remove_exclusions_field_design [INFERRED 0.85]
- **QScout Product Principles Convergence** — claude_product_principles, product_principles, product_positioning [INFERRED 0.80]
- **Brand Color System Across Docs** — design_queens_tricolor, claude_visual_design_palette, docs_email_templates_confirm_signup_brand_gradient [INFERRED 0.75]
- **Motion and Accessibility Audit Findings** — docs_audits_2026_08_24_apple_design_ui_audit_no_press_feedback, docs_audits_2026_08_24_apple_design_ui_audit_highlight_glow_reduced_motion, docs_audits_2026_08_24_apple_design_ui_audit_chat_panel_motion, docs_audits_2026_08_24_apple_design_ui_audit_theme_toggle_recolor, docs_audits_2026_08_24_apple_design_ui_audit_onboarding_step_transition [EXTRACTED 1.00]
- **Superpowers plan-execution workflow requirement** — docs_superpowers_plans_2026_08_11_saved_scholarships, docs_superpowers_plans_2026_08_11_scholarship_source_coverage, docs_superpowers_plans_2026_08_13_catalogue_question_relevance, docs_superpowers_plans_2026_08_13_saved_nav_link, docs_superpowers_plans_2026_08_13_why_qscout_page, superpowers_subagent_driven_development, superpowers_executing_plans [EXTRACTED 1.00]

## Communities (36 total, 8 thin omitted)

### Community 0 - "Catalogue Matching Engine"
Cohesion: 0.06
Nodes (81): amountBucket(), catalogueApplicationHint(), catalogueChecklist(), catalogueConfidence(), catalogueEvaluation(), catalogueMatchScore(), CatalogueQuestion, catalogueQuestions() (+73 more)

### Community 1 - "Auth Screen & Navigation"
Cohesion: 0.07
Nodes (46): AuthScreen(), readableError(), CardNav(), items, NavigationItem, emptyProfile, Onboarding(), toggle() (+38 more)

### Community 2 - "Checklist Matching Tests"
Cohesion: 0.04
Nodes (51): allResolvedChecklist, allUnknownChecklist, baseContext, blackburnAward, blackburnChecklist, blackburnContext, enteringOnlyAward, flaggedIdentityChecklist (+43 more)

### Community 3 - "Chat Assistant"
Cohesion: 0.07
Nodes (40): ChatMessage, POST(), staticCatalogueAwards, ChatAssistant(), ChatMessage, renderMessageText(), ProductTour(), ThemeToggle() (+32 more)

### Community 4 - "Question Relevance Tests"
Cohesion: 0.04
Nodes (45): academicAbilityAward, academicAbilityQuestions, academicPerformanceAward, academicPerformanceQuestions, blackRacializedAward, blackRacializedQuestions, dependentChildrenAward, dependentChildrenQuestions (+37 more)

### Community 5 - "Project Dependencies"
Cohesion: 0.05
Nodes (38): eslint, eslint-config-next, gsap, lucide-react, next, dependencies, gsap, lucide-react (+30 more)

### Community 6 - "Scholarship Scraper & Catalogue API"
Cohesion: 0.12
Nodes (26): GET(), toScholarshipRow(), GET(), toCatalogueAward(), clean(), fetchSource(), mergeAwards(), parseAwards() (+18 more)

### Community 7 - "TypeScript Build Config"
Cohesion: 0.08
Nodes (25): dom, dom.iterable, esnext, next-env.d.ts, .next/types/**/*.ts, node_modules, **/*.ts, **/*.tsx (+17 more)

### Community 8 - "Deadline Reminder Tests"
Cohesion: 0.09
Nodes (19): awardedRow, eightDaysAward, eightDaysRow, inProgressRow, missingRow, mixedCatalogue, mixedResults, mixedRows (+11 more)

### Community 9 - "Email Unsubscribe Flow"
Cohesion: 0.17
Nodes (14): GET(), handle(), htmlResponse(), LABEL_BY_TYPE, parseRequest(), POST(), COLUMN_BY_TYPE, buildUnsubscribeToken() (+6 more)

### Community 10 - "Funding Amount Matching Tests"
Cohesion: 0.10
Nodes (17): anyScore, bigScore1000to5000, bigScoreOver5000, bigScoreUnder1000, fifteenThousandAward, fiveHundredAward, noAmountAward, noAmountScore1000to5000 (+9 more)

### Community 11 - "Deadline Extraction Utilities"
Cohesion: 0.16
Nodes (17): dayMonthPattern, deadlineSortKey(), extractDeadline(), monthDayPattern, monthOrder, months, parseDayMonthPattern, parseMonthAndDay() (+9 more)

### Community 12 - "Notification Emails Plans"
Cohesion: 0.25
Nodes (16): GET(), findQualifyingReminders(), buildProfileNudgeEmail(), buildReminderEmail(), Deadline Reminder Emails Plan, Application Tracker Plan, Profile-Completeness Nudges Plan, Email Unsubscribe Link Plan (+8 more)

### Community 13 - "Silk & WebThreads Backgrounds"
Cohesion: 0.18
Nodes (11): hexToNormalizedRGB(), SilkBackground(), SilkPlane, FAN_MODE, hexToNormalizedRGB(), WebThreadsBackground(), WebThreadsPlane, useCanvasFrameloop() (+3 more)

### Community 14 - "Profile Nudge Emails"
Cohesion: 0.22
Nodes (9): GET(), maxDuration, emptyContext, ScholarshipContext, ProfileNudgeEmailInput, sendProfileNudgeEmail(), getSiteUrl(), sitemap() (+1 more)

### Community 15 - "Brand & Design System Docs"
Cohesion: 0.16
Nodes (15): QScout Brand Palette (Blue #11335D / Yellow #EEBD31 / Red #9D1939), DESIGN.md (QScout Design System), The Blur-First Rule, Ledger Violet (interactive accent color), Queen's Tricolor (identity color system), The Registrar's Glass Ledger (Creative North Star), The Serif-for-Weight Rule, Status Badges Component (Strong Match/Needs Review/Not Eligible) (+7 more)

### Community 16 - "Reminder Email Tests"
Cohesion: 0.14
Nodes (11): ReminderEmailInput, inProgressInput, inProgressResult, notStartedInput, notStartedResult, oneDayInput, oneDayResult, sevenDaysInput (+3 more)

### Community 17 - "CLAUDE.md Product Docs"
Cohesion: 0.19
Nodes (14): CLAUDE.md (QScout Development Guide), Chat Assistant Grounding Design, Deterministic Rules-Based Matching Model, Four-Step Scholarship Onboarding, QScout Product Principles (CLAUDE.md), QScout Product Purpose, Scholarship Data Flow Pipeline, Pre-Handoff Verification Checklist (+6 more)

### Community 18 - "Catalogue Design Plans"
Cohesion: 0.18
Nodes (14): Scholarship Source Coverage Implementation Plan, Entering-Undergrad Audience Filter, Multi-Source Config with Promise.allSettled, Do Not Invent Scholarship Data, Catalogue Eligibility Question Relevance Implementation Plan, Sentence-Scoped Matching with Quoted Evidence, Saved Nav Link Implementation Plan, Deep-Linkable Saved Tab (?view=saved) (+6 more)

### Community 19 - "Audits & Fixes Log"
Cohesion: 0.18
Nodes (11): Authentication/Authorization Audit (no vulnerabilities found), ChatAssistant Accessibility Fixes (focus trap, dialog role), Guided Product Tour Mechanism, Known Limitations and Technical Debt, ProductTour Stale Spotlight Fix (requestAnimationFrame), yearLooksRelevant Ordinal-Year Phrasing Fix, Finding: Chat Assistant Panel Lacks Open/Close Motion (P1-3), Scholarship Source Coverage Design (+3 more)

### Community 20 - "Deadline Reminder Cron"
Cohesion: 0.33
Nodes (7): CatalogueAward, DONE_STATUSES, QualifyingReminder, SavedReminderRow, sendReminderEmail(), ApplicationStatus, One-Shot Reminder-Sent Mechanism

### Community 21 - "Logo Design Assets"
Cohesion: 0.31
Nodes (9): qscout-logo.png (current/light-mode QScout logo, per CLAUDE.md), Soft white glow/halo design style on black background, qscout-logo-dark.png (dark-mode QScout logo), QScout wordmark (glowing white text in oval), Elliptical orbit/ring outline encircling the wordmark, Four-point sparkle/star accent mark, Monochrome black-on-transparent flat vector logo style, "qscout" lowercase italic serif wordmark (+1 more)

### Community 22 - "Profile Nudge Email Tests"
Cohesion: 0.25
Nodes (7): makeAward(), oneAward, oneResult, sevenAwards, sevenResult, twoAwards, twoResult

### Community 23 - "Saved Scholarships Feature"
Cohesion: 0.38
Nodes (7): Saved Scholarships + Deadlines Implementation Plan, extractDeadline Never Guesses, saved_scholarships Table (reference-only), Saved Tab (deadline-sorted), Saved Scholarships + Deadlines Design, Saved Scholarships Data Model (reference not copy), Saved Scholarships Design Scope

### Community 24 - "Sign-up OTP Fix & Email"
Cohesion: 0.40
Nodes (5): Sign-up Session Leak Fix (signOut before signUp), 8-Digit OTP Sign-up Confirmation Flow, Confirm Signup Email Template, Tricolor Gradient Bar (Email Header), {{ .Token }} OTP Placeholder

### Community 25 - "ESLint Config"
Cohesion: 0.40
Nodes (4): compat, __dirname, eslintConfig, __filename

### Community 26 - "RLS Coverage Check"
Cohesion: 0.40
Nodes (3): INTENTIONALLY_PUBLIC_TABLES, schema, tableNames

## Ambiguous Edges - Review These
- `qscout-logo.png (current/light-mode QScout logo, per CLAUDE.md)` → `qscout-logo-dark.png (dark-mode QScout logo)`  [AMBIGUOUS]
  public/qscout-logo-dark.png · relation: dark_mode_variant_of
- `QScout Brand Palette (Blue #11335D / Yellow #EEBD31 / Red #9D1939)` → `Ledger Violet (interactive accent color)`  [AMBIGUOUS]
  CLAUDE.md · relation: conceptually_related_to

## Knowledge Gaps
- **283 isolated node(s):** `compat`, `__dirname`, `eslintConfig`, `__filename`, `nextConfig` (+278 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `qscout-logo.png (current/light-mode QScout logo, per CLAUDE.md)` and `qscout-logo-dark.png (dark-mode QScout logo)`?**
  _Edge tagged AMBIGUOUS (relation: dark_mode_variant_of) - confidence is low._
- **What is the exact relationship between `QScout Brand Palette (Blue #11335D / Yellow #EEBD31 / Red #9D1939)` and `Ledger Violet (interactive accent color)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **Why does `CatalogueAward` connect `Deadline Reminder Cron` to `Catalogue Matching Engine`, `Checklist Matching Tests`, `Chat Assistant`, `Question Relevance Tests`, `Scholarship Scraper & Catalogue API`, `Deadline Reminder Tests`, `Funding Amount Matching Tests`, `Profile Nudge Emails`, `Reminder Email Tests`, `Profile Nudge Email Tests`?**
  _High betweenness centrality (0.101) - this node is a cross-community bridge._
- **Why does `getSupabaseAdminClient()` connect `Scholarship Scraper & Catalogue API` to `Chat Assistant`, `Email Unsubscribe Flow`, `Notification Emails Plans`, `Profile Nudge Emails`, `Deadline Reminder Cron`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Why does `Eligibility Groups Multiselect and Identity Signal Design` connect `Auth Screen & Navigation` to `Catalogue Matching Engine`, `Checklist Matching Tests`, `Question Relevance Tests`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **What connects `compat`, `__dirname`, `eslintConfig` to the rest of the system?**
  _283 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Catalogue Matching Engine` be split into smaller, more focused modules?**
  _Cohesion score 0.057203956161454156 - nodes in this community are weakly interconnected._