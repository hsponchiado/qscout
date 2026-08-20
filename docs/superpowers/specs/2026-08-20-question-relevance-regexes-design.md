# Catalogue question-relevance regex fix design

## Problem

QScout generates per-award eligibility questions by regex-matching a small set of "signal" keywords (`app/lib/catalogue-matching.ts`'s `signalRules`) against each catalogue award's published requirement sentences, then shows the matched sentence as "Published wording" evidence for the question. When a keyword matches a sentence that doesn't actually support the question being asked, the student sees a scholarship-specific question quoting evidence that has nothing to do with what's being asked — directly contradicting this project's second product principle ("Explain every question... A scholarship-specific question must show the published information that caused QScout to ask it").

This was first spotted on the "Queen's School of English 75th Anniversary Award," where two of its four generated questions cited irrelevant evidence:
- The "year" question quoted *"Application is by specified English composition and application form submitted to the Queen's School of English in **July of each year**"* — "each year" refers to the annual application cycle, not the student's year of study.
- The "academic" question quoted *"Awarded to students enrolled in the Canadian **Academic** English Experience Program..."* — "Academic" here is part of the program's own name, not a GPA/standing statement.

A scan of the full live catalogue (155 awards, 420 generated questions) confirmed this is narrow, not structural: only 2 of the 7 `signalRules` entries (`year` and `academic`) are prone to it, because their trigger words are common enough in English to appear in unrelated senses. At least 7 clean instances of the "year" false positive were found (Margaret Hooey Governance Award, Norman/Ian/Lorna Rogers Scholarship, Gordon A. Snider Prize, Sir Wilfrid Laurier Memorial Prize, and others) plus several "academic" false positives (a program name, a calendar-year reference, a field-of-study phrase). The other five rules (`program`, `impact`, `need`, `residency`, `experience`) use specific enough phrases that no comparable word-sense collision was found.

## Scope

**In scope:**
- Tighten the `year` and `academic` `signalRules` keyword regexes in `app/lib/catalogue-matching.ts` so they only fire on phrasing that actually supports the question, not on any bare occurrence of the trigger word.
- Extend the existing `scripts/check-catalogue-question-relevance.mts` with regression tests pinning both confirmed false-positive cases as must-not-match, plus sanity checks that legitimate phrasing still matches.
- Verify the new regexes against the full live catalogue (not just the two known cases) to catch both remaining false positives and any newly-lost legitimate matches, since a regex correction can go wrong in either direction.

**Out of scope:**
- The other 5 signal rules (`program`, `impact`, `need`, `residency`, `experience`) — confirmed reliable by the catalogue scan, not touched.
- A general AI-assisted or scoring-based relevance verifier. Rejected in favor of the targeted regex fix: the actual problem is narrow (2 of 7 rules), and this project's own stated convention is "deterministic, inspectable matching rules over opaque scoring."
- Any change to how evidence sentences are displayed, to the checklist status-resolution logic (`resolveSignal` and friends), or to any question's label text. The `experience` signal's slightly generic label (noticed in passing on the same award, matching on "composition") was not confirmed as a systemic problem by the catalogue scan and is left alone to keep this fix narrowly scoped.
- Any change to sentence-splitting (`catalogueRequirementSentences`) or the existing `exclude` field mechanism already used by the `program` and `year` rules — the fix works within that existing mechanism, not around it.

## Design

### Positive, phrase-anchored patterns instead of loose catch-alls

Both broken rules currently include one alternative that matches the trigger word bare, with no surrounding context requirement. The fix replaces each with a version that requires the trigger word to appear in an actual standing/ordinal-specific phrase — a positive requirement, not a growing exclude-list, since blocklisting every possible unrelated phrase containing "year" or "academic" doesn't generalize to catalogue entries not already sampled.

**`year`** — current keyword:
```
/entering|\byear\b|upper year|final year|\bgraduat|beyond the second|second, third|third or fourth/i
```
New keyword (the bare `\byear\b`, `upper year`, and `final year` alternatives collapse into one ordinal-anchored pattern; every other alternative is unchanged):
```
/entering|\b(?:first|second|third|fourth|fifth|final|upper|senior|graduating|current)\s+year\b|\bgraduat|beyond the second|second, third|third or fourth/i
```
The existing `exclude: /\bany year\b/i` is unchanged — "open to students in any year" should still be excluded.

**`academic`** — current keyword:
```
/academic|gpa|average|\bstanding\b|grades|merit/i
```
New keyword (only the bare `academic` alternative changes; `gpa`/`average`/`standing`/`grades`/`merit` are untouched):
```
/academic\s+(?:standing|performance|achievement|status|record|excellence)|gpa|average|\bstanding\b|grades|merit/i
```

Checked against every confirmed false positive from the catalogue scan: neither new pattern matches "each year," "every year," "prior to 15 February in each year," "Canadian Academic English Experience Program," "close of each academic year," or "academic plan offered by the School of Kinesiology." Both still match ordinary phrasing like "second year," "upper year," "final year," "academic standing," and "academic performance."

### Verification against the live catalogue, not just the two known cases

Because tightening a regex can lose legitimate matches as easily as it removes false ones (e.g., a hypothetical "year two" or "year three" phrasing — reversed order from the ordinal-then-year pattern above — wouldn't match the new `year` regex), the fix must be checked against the full live catalogue's actual text before being considered done, not just the two originally-reported cases. This is a manual/scripted comparison step (before-vs-after question counts per award, spot-checking any award whose generated questions changed), not a new permanent test — the permanent regression coverage lives in the extended check script below.

### Testing

`scripts/check-catalogue-question-relevance.mts` already exists and self-checks these rules — extended rather than replaced, matching this repo's established convention:
- New regression case: the "each year" deadline-cycle sentence does NOT generate a `year` question.
- New regression case: the "Canadian Academic English Experience Program" sentence does NOT generate an `academic` question.
- New regression case: a sentence like "must be entering their second year of study" still DOES generate a `year` question (legitimate match preserved).
- New regression case: a sentence like "must maintain a strong academic standing" still DOES generate an `academic` question (legitimate match preserved).

## Edge cases

- **A sentence containing both a genuine year-of-study mention and unrelated "year" usage** (e.g., "second-year students must apply by March of each year"): the ordinal-anchored pattern matches on "second year" specifically, so the sentence still correctly triggers the `year` question — the fix narrows what counts as a match, it doesn't require the whole sentence to be about only one thing.
- **A legitimate case the new regex might miss** (e.g., "year two" or "year three," reversed order from the ordinal-then-year pattern): not confirmed to exist in the current catalogue by the scan, but the live-catalogue verification step above is specifically meant to catch this kind of regression before shipping, not to be discovered later by another student screenshot.
- **Static scholarships** (the 7 hand-authored awards) use a different, hand-written question list (`app/lib/scholarships-data.ts`), not `signalRules` — unaffected by this fix entirely.
