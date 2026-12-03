# Scholarship data flow

```text
Queen's public scholarship page
        ↓
/api/scholarships (fetch, parse, clean, deduplicate, cache)
        ↓
/scholarships catalogue
        ↓
profile-based deterministic ranking
        ↓
Strong match / Needs review / not recommended
        ↓
/eligibility for unanswered scholarship-specific conditions
        ↓
official Queen's source for confirmation or application
```

The current primary catalogue source is:

`https://www.queensu.ca/registrar/financial-aid/application-required/current-students/scholarships-awards`

The API route is cached with a one-day revalidation period. The parser relies on the structure of the public HTML page, so changes to Queen's markup can break extraction. Parser changes should be tested against real representative headings and descriptions.

A source's `sectionAllowlist` must name the section **as `parseAwards` assigns it**, which is the innermost heading above the award — an accordion category (`<h3 class="mb-0">`) counts as a section boundary just like an `<h2>`. Allowlisting the outer `<h2>` when the awards actually sit under an accordion inside it matches nothing, and `fetchSource` then throws `No scholarship headings found` for that whole source. Two of the four sources were silently failing this way (39 awards missing) until the allowlists were corrected to `"Automatic Named Admission Awards"` and `["Automatic Awards", "Faculty Specific"]`. When a source fails, its existing rows are deliberately left active and frozen rather than deactivated, so this kind of breakage is invisible in the UI — check `failedUrls` in the cron response, not the award count.

A catalogue award's `sourceUrl` is a **deep link, not the plain page URL**: Queen's marks most awards with an empty anchor inside the heading (`<h3><a id="minkler-f-w" …></a>F. W. Minkler Award</h3>`), the parser captures that id, and `fetchSource` appends it as a fragment. The source page's own script expands the surrounding collapsed accordion when the fragment is present, so "View official Queen's scholarship page" lands on the award instead of the top of a ~6,000px list. 136 of 160 awards currently carry one; a heading with no anchor keeps the plain page URL. Because of this, **never compare a stored `source_url` to a source page URL with `===` or a `Set.has`** — `computeDeactivationIds` (`app/lib/scholarship-sync.ts`) strips the fragment from both sides first, and without that every row would look like it belonged to a source that did not run, so a scrape would silently stop deactivating removed awards. Self-checked by `scripts/check-scholarship-sync.mts`.
