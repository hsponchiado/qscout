# Graph Report - qscout  (2026-08-13)

## Corpus Check
- 45 files · ~117,625 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 295 nodes · 523 edges · 16 communities (13 shown, 3 thin omitted)
- Extraction: 96% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 17 edges (avg confidence: 0.85)
- Token cost: 281,193 input · 0 output

## Community Hubs (Navigation)
- Documentation & Product Principles
- Scholarship Matching & Eligibility Logic
- Onboarding, Auth & Profile UI
- TypeScript Config
- Catalogue Question Relevance Self-Check
- Build Tooling & Dev Dependencies
- Runtime Dependencies
- Scholarship Catalogue API Route
- QScout Logo & Brand Identity
- App Layout & Theme Toggle
- Web Threads Background Shader
- ESLint Flat Config
- Campusjot Logo Anomaly
- Next.js Config
- Next Env Types

## God Nodes (most connected - your core abstractions)
1. `QScout Development Guide` - 40 edges
2. `getSupabaseClient()` - 17 edges
3. `compilerOptions` - 15 edges
4. `loadProfile()` - 11 edges
5. `ScholarshipMatchesPage()` - 11 edges
6. `app/scholarships/page.tsx` - 11 edges
7. `Saved Scholarships + Deadlines Implementation Plan` - 11 edges
8. `initiallyLooksEligible()` - 10 edges
9. `ScholarshipCheckPage()` - 9 edges
10. `QScout` - 9 edges

## Surprising Connections (you probably didn't know these)
- `extractDeadline Never Guesses` --semantically_similar_to--> `Accuracy Before Quantity`  [INFERRED] [semantically similar]
  docs/superpowers/plans/2026-08-11-saved-scholarships.md → CLAUDE.md
- `Do Not Invent Scholarship Data` --semantically_similar_to--> `Accuracy Before Quantity`  [INFERRED] [semantically similar]
  docs/superpowers/plans/2026-08-11-scholarship-source-coverage.md → CLAUDE.md
- `Why QScout Content Sourced Only From CLAUDE.md` --semantically_similar_to--> `Accuracy Before Quantity`  [INFERRED] [semantically similar]
  docs/superpowers/specs/2026-08-13-why-qscout-page-design.md → CLAUDE.md
- `Sentence-Scoped Matching with Quoted Evidence` --semantically_similar_to--> `Explain Every Question`  [INFERRED] [semantically similar]
  docs/superpowers/plans/2026-08-13-catalogue-question-relevance.md → CLAUDE.md
- `Device-Local Scholarship Answers` --semantically_similar_to--> `saved_scholarships Table (reference-only)`  [INFERRED] [semantically similar]
  CLAUDE.md → docs/superpowers/plans/2026-08-11-saved-scholarships.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Superpowers plan-execution workflow requirement** — docs_superpowers_plans_2026_08_11_saved_scholarships, docs_superpowers_plans_2026_08_11_scholarship_source_coverage, docs_superpowers_plans_2026_08_13_catalogue_question_relevance, docs_superpowers_plans_2026_08_13_saved_nav_link, docs_superpowers_plans_2026_08_13_why_qscout_page, superpowers_subagent_driven_development, superpowers_executing_plans [EXTRACTED 1.00]
- **Spec-then-plan feature development pattern** — docs_superpowers_plans_2026_08_11_saved_scholarships, docs_superpowers_specs_2026_08_11_saved_scholarships_design, docs_superpowers_plans_2026_08_11_scholarship_source_coverage, docs_superpowers_specs_2026_08_11_scholarship_source_coverage_design, docs_superpowers_plans_2026_08_13_catalogue_question_relevance, docs_superpowers_specs_2026_08_13_catalogue_question_relevance_design, docs_superpowers_plans_2026_08_13_saved_nav_link, docs_superpowers_specs_2026_08_13_saved_nav_link_design, docs_superpowers_plans_2026_08_13_why_qscout_page, docs_superpowers_specs_2026_08_13_why_qscout_page_design, claude_qscout_dev_guide [INFERRED 0.85]
- **Never-invent-data principle across QScout** — claude_accuracy_before_quantity, docs_superpowers_plans_2026_08_11_saved_scholarships_never_invent_deadline, docs_superpowers_plans_2026_08_11_scholarship_source_coverage_no_invented_data, docs_superpowers_specs_2026_08_13_why_qscout_page_design_content_sourced_from_claude_md [INFERRED 0.85]

## Communities (16 total, 3 thin omitted)

### Community 0 - "Documentation & Product Principles"
Cohesion: 0.06
Nodes (67): app/api/scholarships/route.ts, app/components/CardNav.tsx, app/components/Onboarding.tsx, app/components/SilkBackground.tsx, app/components/WebThreadsBackground.tsx, app/eligibility/page.tsx, app/lib/catalogue-matching.ts, app/lib/deadline.ts (+59 more)

### Community 1 - "Scholarship Matching & Eligibility Logic"
Cohesion: 0.08
Nodes (49): hexToNormalizedRGB(), SilkBackground(), SilkPlane, catalogueApplicationHint(), CatalogueAward, catalogueEvaluation(), CatalogueQuestion, catalogueQuestions() (+41 more)

### Community 2 - "Onboarding, Auth & Profile UI"
Cohesion: 0.13
Nodes (28): AuthScreen(), readableError(), CardNav(), items, NavigationItem, Logo(), emptyProfile, Onboarding() (+20 more)

### Community 3 - "TypeScript Config"
Cohesion: 0.08
Nodes (25): dom, dom.iterable, esnext, next-env.d.ts, .next/types/**/*.ts, node_modules, **/*.ts, **/*.tsx (+17 more)

### Community 4 - "Catalogue Question Relevance Self-Check"
Cohesion: 0.09
Nodes (20): deptStudentAward, deptStudentProgramQuestion, deptStudentQuestions, gowan, gowanQuestions, graduatingAward, graduatingQuestions, mailingAward (+12 more)

### Community 5 - "Build Tooling & Dev Dependencies"
Cohesion: 0.09
Nodes (21): eslint, eslint-config-next, devDependencies, eslint, eslint-config-next, @types/node, @types/react, @types/react-dom (+13 more)

### Community 6 - "Runtime Dependencies"
Cohesion: 0.12
Nodes (17): gsap, lucide-react, next, dependencies, gsap, lucide-react, next, react (+9 more)

### Community 7 - "Scholarship Catalogue API Route"
Cohesion: 0.29
Nodes (9): clean(), fetchSource(), GET(), mergeAwards(), parseAwards(), revalidate, Source, sources (+1 more)

### Community 8 - "QScout Logo & Brand Identity"
Cohesion: 0.31
Nodes (9): qscout-logo.png (current/light-mode QScout logo, per CLAUDE.md), Soft white glow/halo design style on black background, qscout-logo-dark.png (dark-mode QScout logo), QScout wordmark (glowing white text in oval), Elliptical orbit/ring outline encircling the wordmark, Four-point sparkle/star accent mark, Monochrome black-on-transparent flat vector logo style, "qscout" lowercase italic serif wordmark (+1 more)

### Community 10 - "Web Threads Background Shader"
Cohesion: 0.50
Nodes (4): FAN_MODE, hexToNormalizedRGB(), WebThreadsBackground(), WebThreadsPlane

### Community 11 - "ESLint Flat Config"
Cohesion: 0.40
Nodes (4): compat, __dirname, eslintConfig, __filename

### Community 12 - "Campusjot Logo Anomaly"
Cohesion: 0.50
Nodes (5): Brand name mismatch: file depicts "campusjot" wordmark, not "QScout", campusjot-logo.png (logo image), "campusjot" wordmark (black italic script, elongated oval/ring outline, dot-and-sparkle accents), public/qscout-logo.png (current QScout logo, per CLAUDE.md), QScout (Queen's University scholarship discovery app)

## Ambiguous Edges - Review These
- `campusjot-logo.png (logo image)` → `QScout (Queen's University scholarship discovery app)`  [AMBIGUOUS]
  public/campusjot-logo.png · relation: possible_legacy_leftover_asset_of
- `qscout-logo-dark.png (dark-mode QScout logo)` → `qscout-logo.png (current/light-mode QScout logo, per CLAUDE.md)`  [AMBIGUOUS]
  public/qscout-logo-dark.png · relation: dark_mode_variant_of

## Knowledge Gaps
- **100 isolated node(s):** `revalidate`, `Source`, `sources`, `TaggedAward`, `NavigationItem` (+95 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `campusjot-logo.png (logo image)` and `QScout (Queen's University scholarship discovery app)`?**
  _Edge tagged AMBIGUOUS (relation: possible_legacy_leftover_asset_of) - confidence is low._
- **What is the exact relationship between `qscout-logo-dark.png (dark-mode QScout logo)` and `qscout-logo.png (current/light-mode QScout logo, per CLAUDE.md)`?**
  _Edge tagged AMBIGUOUS (relation: dark_mode_variant_of) - confidence is low._
- **Why does `app/components/Onboarding.tsx` connect `Documentation & Product Principles` to `Onboarding, Auth & Profile UI`?**
  _High betweenness centrality (0.096) - this node is a cross-community bridge._
- **Why does `app/components/CardNav.tsx` connect `Documentation & Product Principles` to `Onboarding, Auth & Profile UI`?**
  _High betweenness centrality (0.093) - this node is a cross-community bridge._
- **What connects `revalidate`, `Source`, `sources` to the rest of the system?**
  _100 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Documentation & Product Principles` be split into smaller, more focused modules?**
  _Cohesion score 0.0642243328810493 - nodes in this community are weakly interconnected._
- **Should `Scholarship Matching & Eligibility Logic` be split into smaller, more focused modules?**
  _Cohesion score 0.08020050125313283 - nodes in this community are weakly interconnected._