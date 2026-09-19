# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Queen's University students (undergraduate and graduate) searching for scholarships, bursaries, and awards. They are trying to find funding they qualify for without manually digging through scattered, hard-to-parse university pages, and to understand exactly what each award requires before committing time to an application.

## Product Purpose

QScout discovers, filters, and explains scholarships, bursaries, and awards from the published Queen's University catalogue, matches them to a student's own profile, and points the student back to the official Queen's page to apply. The goal is real deployment: current Queen's students actually using it to find and apply for funding, not a demo or portfolio piece.

## Positioning

QScout's eligibility answers are grounded in the live, published Queen's catalogue: every scholarship-specific question is backed by a quoted evidence sentence from the actual published requirement, and matching runs on deterministic rules rather than AI guesswork or invented thresholds. A signed-in chat assistant (Gemini, grounded in the same live catalogue) answers open-ended questions without hallucinating requirements. A generic scholarship search or listing site cannot truthfully make either claim.

## Operating Context

Students sign up, complete a scholarship-focused onboarding (program, year, study stage, academic standing, financial need, residency, award preferences), then browse a ranked, searchable catalogue fetched live from Queen's public scholarship page (cached 24h). Strong matches, needs-review awards, and non-matches are separated. Each scholarship can generate its own eligibility questions from its published description; answers are saved per user. Students can save awards, get a one-time deadline reminder email (~7 days out) via a cron job, update their profile in settings, and ask the chat assistant questions. Every strong match links back to the official Queen's page as the final word.

## Capabilities and Constraints

- Scholarship-only scope: no internships, jobs, research openings, clubs, events, or general opportunity feeds in the primary product.
- Eligibility matching is deterministic, sentence-scoped rule matching (`app/lib/catalogue-matching.ts`), not AI; the Gemini-backed chat assistant is a separate, signed-in-only feature grounded in the live catalogue.
- Must never invent a requirement, deadline, dollar value, or GPA/academic-standing threshold; when the source gives no number, QScout says so instead of asking a fabricated question.
- Every scholarship-specific question must display the actual published evidence sentence that caused QScout to ask it.
- Must not re-ask information already supplied during onboarding or in settings.
- "I'm not sure" or an unanswered eligibility question defaults to "Needs review," never a silent match or hard rejection.
- Identity, residency, financial-need, disability, and similarly sensitive answers stay optional wherever possible and are never exposed publicly.
- QScout is not affiliated with, endorsed by, or operated by Queen's University; eligibility results are guidance, not final award decisions, and the official Queen's page and awarding institution remain authoritative.
- Auth and data persistence run on Supabase (Postgres + Auth) with Row Level Security scoped to the owning user.

## Brand Commitments

Name: QScout. Existing logo assets live in `public/` (light and dark variants). Palette is Queen's-inspired blue, yellow, and red. Product language may say "Built for Queen's students" but must never imply official Queen's status; the non-affiliation disclaimer is a standing requirement, not optional copy.

## Evidence on Hand

None yet: no testimonials, case studies, pilot feedback, or user research exist. Future design and copy work must not fabricate any.

## Product Principles

1. Accuracy before quantity — never invent a requirement, deadline, dollar value, or threshold.
2. Show the receipt — every scholarship-specific question displays the published evidence sentence behind it.
3. Don't ask twice — reuse what onboarding and settings already captured.
4. Uncertainty defaults to review, never to a false positive or a hard rejection.
5. QScout guides; Queen's decides — every strong match routes back to the official source for the final word.
