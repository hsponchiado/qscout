# Static Need-Based Awards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 5 hand-curated, need-based/identity-specific bursaries (Ontario Indigenous Student Bursary, Ontario First Generation Bursary, Bill 7 Award, TELUS Student Bursaries, Canadian Nurses Foundation Bursaries) to QScout's static featured award list, plus one new eligibility-group option needed for the Bill 7 Award.

**Architecture:** Two additive tasks — new data entries in `app/lib/scholarships-data.ts` and `app/lib/scholarship-profile.ts` (Task 1), then profile-based auto-fill wiring in `app/scholarships/page.tsx`'s existing `deriveStaticAnswers()` (Task 2). No changes to the live-catalogue scraper or `catalogue-matching.ts`'s `signalRules` — these 5 awards use the same fully self-contained `ScholarshipDefinition` pattern the existing 6 static awards already use.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript.

## Global Constraints

- Every new award follows the exact existing `ScholarshipDefinition` shape (`id`, `title`, `label`, `summary`, `value`, `application`, `requirements`, `questions`, `evaluate`) — no new fields, no new types.
- Every `evaluate` function returns one of exactly three outcomes — `not-eligible` when a hard-required answer is `"no"`, `match` when every core criterion is satisfied, `review` otherwise — matching every existing static award's pattern.
- Schulich Leader Scholarships, TD Scholarships for Community Leadership, Loran Award, WeRPN bursaries, and OSAP-as-a-standalone-award are explicitly excluded this round (see the design spec's evaluation section for why) — do not add them.
- The Canadian Nurses Foundation Bursaries entry's `deriveStaticAnswers` default must NOT infer nursing-program status from `context.program` — Queen's onboarding's `programs` list (Arts & Science only) has no "Nursing" value, and guessing off an unrelated value like "Health Sciences" risks a false match. Leave it `"unsure"`.
- Curly apostrophes (`’`), not straight ones (`'`), in all user-facing copy — matches every existing string in `scholarships-data.ts`.

---

### Task 1: New award data and eligibility-group option

**Files:**
- Modify: `app/lib/scholarship-profile.ts` (the `eligibilityGroups` array)
- Modify: `app/lib/scholarships-data.ts` (append 5 entries to the `scholarships` array)

**Interfaces:**
- Produces: 5 new `ScholarshipDefinition` objects with ids `"ontario-indigenous-bursary"`, `"ontario-first-generation-bursary"`, `"bill-7-award"`, `"telus-student-bursary"`, `"cnf-nursing-bursary"` — these exact id strings are what Task 2's `deriveStaticAnswers()` keys off of. Also produces the string `"2SLGBTQ+ student"` as a new `eligibilityGroups` value, which Task 2's Bill 7 Award default also keys off of.

- [ ] **Step 1: Add the new eligibility-group option**

In `app/lib/scholarship-profile.ts`, find:

```ts
export const eligibilityGroups = [
  "Indigenous student",
  "Black or racialized student",
  "First-generation university student",
  "Student with a disability",
  "Varsity athlete",
  "Student with dependants",
] as const;
```

Replace with (one new line added, nothing else changed):

```ts
export const eligibilityGroups = [
  "Indigenous student",
  "Black or racialized student",
  "First-generation university student",
  "Student with a disability",
  "Varsity athlete",
  "Student with dependants",
  "2SLGBTQ+ student",
] as const;
```

- [ ] **Step 2: Append the 5 new award definitions**

In `app/lib/scholarships-data.ts`, find the closing of the `scholarships` array:

```ts
  {
    id: "athletic-awards",
    title: "Athletic Scholarships and Bursaries",
    label: "Student athletes",
    summary: "Athletics-related awards for eligible students participating in Queen’s inter-university sport.",
    value: "Varies by award",
    application: "Many athletic awards have no separate student application; selection is handled with Athletics and Recreation and Financial Aid.",
    requirements: [
      "Be a current student eligible to participate in Queen’s inter-university athletics.",
      "Be selected or supported through the applicable varsity team and Athletics and Recreation process.",
      "Maintain the academic and enrollment conditions attached to the award.",
      "Some need-based athletic bursaries may require additional financial-aid information.",
    ],
    questions: [
      { id: "student", label: "Are you currently enrolled at Queen’s?", options: yesNoUnsure },
      { id: "varsity", label: "Are you on, or being recruited to, a Queen’s inter-university varsity team?", options: yesNoUnsure },
      { id: "academic", label: "Can you meet the academic and enrollment conditions for your team and award?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.student === "no" || answers.varsity === "no") return { status: "not-eligible", reason: "These awards are connected to current Queen’s inter-university varsity participation." };
      if (answers.student === "yes" && answers.varsity === "yes" && answers.academic === "yes") return { status: "match", reason: "Your answers fit the main student-athlete pathway for these awards." };
      return { status: "review", reason: "Confirm your current enrollment, varsity participation, and academic standing with the team process." };
    },
  },
];
```

Replace the final `},\n];` (the closing of the `athletic-awards` entry and the array) with the `athletic-awards` entry unchanged, followed by these 5 new entries, followed by the array's closing `];`:

```ts
  {
    id: "athletic-awards",
    title: "Athletic Scholarships and Bursaries",
    label: "Student athletes",
    summary: "Athletics-related awards for eligible students participating in Queen’s inter-university sport.",
    value: "Varies by award",
    application: "Many athletic awards have no separate student application; selection is handled with Athletics and Recreation and Financial Aid.",
    requirements: [
      "Be a current student eligible to participate in Queen’s inter-university athletics.",
      "Be selected or supported through the applicable varsity team and Athletics and Recreation process.",
      "Maintain the academic and enrollment conditions attached to the award.",
      "Some need-based athletic bursaries may require additional financial-aid information.",
    ],
    questions: [
      { id: "student", label: "Are you currently enrolled at Queen’s?", options: yesNoUnsure },
      { id: "varsity", label: "Are you on, or being recruited to, a Queen’s inter-university varsity team?", options: yesNoUnsure },
      { id: "academic", label: "Can you meet the academic and enrollment conditions for your team and award?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.student === "no" || answers.varsity === "no") return { status: "not-eligible", reason: "These awards are connected to current Queen’s inter-university varsity participation." };
      if (answers.student === "yes" && answers.varsity === "yes" && answers.academic === "yes") return { status: "match", reason: "Your answers fit the main student-athlete pathway for these awards." };
      return { status: "review", reason: "Confirm your current enrollment, varsity participation, and academic standing with the team process." };
    },
  },
  {
    id: "ontario-indigenous-bursary",
    title: "Ontario Indigenous Student Bursary",
    label: "Indigenous students",
    summary: "A need-based bursary administered through OSAP for self-identified Indigenous students attending a publicly-assisted Ontario college, university, or Indigenous Institute.",
    value: "$1,000 to $3,500 (set by the institution)",
    application: "Submit a separate Ontario Indigenous Student Bursary application through your institution’s financial aid office, in addition to your OSAP application.",
    requirements: [
      "Self-identify as First Nations, Métis, or Inuit.",
      "Demonstrate financial need.",
      "Attend a publicly-assisted Ontario college, university, or Indigenous Institute; Queen’s qualifies.",
      "Submit a separate bursary application through your institution beyond your regular OSAP application.",
    ],
    questions: [
      { id: "identify", label: "Do you self-identify as First Nations, Métis, or Inuit?", helper: "Only share what you are comfortable sharing. QScout uses this answer to narrow the match.", options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "prefer-not", label: "Prefer not to say" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.identify === "no" || answers.need === "no") return { status: "not-eligible", reason: "This bursary requires self-identifying as First Nations, Métis, or Inuit, and demonstrating financial need." };
      if (answers.identify === "yes" && answers.need === "yes") return { status: "match", reason: "Your answers fit the main self-identification and financial-need requirements." };
      return { status: "review", reason: "Confirm your self-identification and financial need before applying through your institution." };
    },
  },
  {
    id: "ontario-first-generation-bursary",
    title: "Ontario First Generation Bursary",
    label: "First-generation students",
    summary: "A need-based bursary administered through OSAP for students whose parent(s) have never attended a postsecondary program.",
    value: "$1,000 to $3,500 (set by the institution)",
    application: "Submit a separate Ontario First Generation Bursary application through your institution’s financial aid office, in addition to your OSAP application.",
    requirements: [
      "Your parent(s) have never participated in postsecondary studies, full-time or part-time, anywhere.",
      "Enrolled in a first-entry undergraduate program; second-entry programs such as law or medicine, and graduate programs, are not eligible.",
      "Do not already hold a postsecondary degree, diploma, or certificate.",
      "Demonstrate financial need.",
      "Attend a publicly-assisted Ontario college or university; Queen’s qualifies.",
    ],
    questions: [
      { id: "firstGen", label: "Are you the first in your family to attend a postsecondary program?", options: yesNoUnsure },
      { id: "firstEntry", label: "Are you enrolled in a first-entry undergraduate program (not law, medicine, or graduate studies)?", options: yesNoUnsure },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.firstGen === "no" || answers.firstEntry === "no" || answers.need === "no") return { status: "not-eligible", reason: "This bursary requires being the first in your family to attend a postsecondary program, enrollment in a first-entry undergraduate program, and demonstrated financial need." };
      if (answers.firstGen === "yes" && answers.firstEntry === "yes" && answers.need === "yes") return { status: "match", reason: "Your answers fit the main first-generation, first-entry-program, and financial-need requirements." };
      return { status: "review", reason: "Confirm your first-generation status, program type, and financial need before applying through your institution." };
    },
  },
  {
    id: "bill-7-award",
    title: "Bill 7 Award",
    label: "2SLGBTQ+ students",
    summary: "A one-time award for 2SLGBTQ+ students with financial need attending their first postsecondary program at an Ontario institution.",
    value: "$4,000 one-time",
    application: "Apply through your institution’s financial aid office; check whether a separate application or self-identification form is required.",
    requirements: [
      "Self-identify as 2SLGBTQ+.",
      "Demonstrate financial need.",
      "Attending your first postsecondary program at an Ontario institution.",
    ],
    questions: [
      { id: "identify", label: "Do you self-identify as 2SLGBTQ+?", helper: "Only share what you are comfortable sharing. QScout uses this answer to narrow the match.", options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }, { value: "prefer-not", label: "Prefer not to say" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "firstProgram", label: "Is this your first postsecondary program?", options: yesNoUnsure },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.identify === "no" || answers.firstProgram === "no" || answers.need === "no") return { status: "not-eligible", reason: "This award requires self-identifying as 2SLGBTQ+, being in your first postsecondary program, and demonstrating financial need." };
      if (answers.identify === "yes" && answers.firstProgram === "yes" && answers.need === "yes") return { status: "match", reason: "Your answers fit the main self-identification, program, and financial-need requirements." };
      return { status: "review", reason: "Confirm your self-identification, program status, and financial need before applying through your institution." };
    },
  },
  {
    id: "telus-student-bursary",
    title: "TELUS Student Bursaries",
    label: "Critical financial need",
    summary: "A national bursary program for students facing critical financial need, open to any field of study.",
    value: "$5,000 toward tuition",
    application: "Apply directly through TELUS’s own bursary application; check their official page for the current cycle’s opening and closing dates.",
    requirements: [
      "Enrolled or planning to enrol full-time at a recognized Canadian post-secondary institution.",
      "Demonstrate critical financial need, beyond typical need-based aid.",
      "Open to students in any field of study.",
    ],
    questions: [
      { id: "enrolled", label: "Are you enrolled, or planning to enrol, full-time at a recognized Canadian institution?", options: yesNoUnsure },
      { id: "criticalNeed", label: "Would you describe your financial situation as critical, beyond typical financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.enrolled === "no" || answers.criticalNeed === "no") return { status: "not-eligible", reason: "This bursary is for students enrolled full-time at a Canadian institution who face critical financial need." };
      if (answers.enrolled === "yes" && answers.criticalNeed === "yes") return { status: "match", reason: "Your answers fit the main enrollment and critical-need requirements." };
      return { status: "review", reason: "Confirm your enrollment status and the severity of your financial need before applying." };
    },
  },
  {
    id: "cnf-nursing-bursary",
    title: "Canadian Nurses Foundation Bursaries",
    label: "Nursing students",
    summary: "Need-based bursaries for nursing students across Canada; one application considers you for every award you qualify for.",
    value: "Varies by award (CNF distributes over $400,000 annually across all its scholarships and bursaries)",
    application: "One online application through the Canadian Nurses Foundation’s portal considers you for every scholarship and bursary you’re eligible for.",
    requirements: [
      "Canadian citizen or permanent resident.",
      "Enrolled in a nursing program in Canada (a Bachelor of Nursing Science or equivalent RN-track program qualifies).",
      "Have completed at least 4 courses in your program, with at least 2 semesters remaining after you apply.",
      "Currently enrolled and actively studying in the program you’re applying for.",
      "Demonstrate financial need for bursary consideration, separate from CNF’s merit-based scholarships.",
    ],
    questions: [
      { id: "nursing", label: "Are you enrolled in a nursing program (e.g. a Bachelor of Nursing Science) in Canada?", options: yesNoUnsure },
      { id: "citizenship", label: "What is your citizenship or residency status?", options: [{ value: "canadian", label: "Canadian citizen" }, { value: "permanent-resident", label: "Permanent resident" }, { value: "other", label: "Another status" }, { value: "unsure", label: "I’m not sure" }] },
      { id: "progress", label: "Have you completed at least 4 courses, with at least 2 semesters left in your program?", options: yesNoUnsure },
      { id: "need", label: "Do you expect to demonstrate financial need?", options: yesNoUnsure },
    ],
    evaluate: (answers) => {
      if (answers.nursing === "no" || answers.need === "no" || answers.citizenship === "other") return { status: "not-eligible", reason: "These bursaries require enrollment in a Canadian nursing program, Canadian citizenship or permanent residency, and demonstrated financial need." };
      if (answers.nursing === "yes" && answers.need === "yes" && answers.progress === "yes" && ["canadian", "permanent-resident"].includes(answers.citizenship)) return { status: "match", reason: "Your answers fit the main program, citizenship, progress, and financial-need requirements." };
      return { status: "review", reason: "Confirm your program enrollment, citizenship status, program progress, and financial need before applying." };
    },
  },
];
```

- [ ] **Step 3: Run build and lint**

Run: `npm run build`
Expected: succeeds, no type errors.

Run: `npm run lint`
Expected: same pre-existing warning count as before this task — no new warnings or errors.

- [ ] **Step 4: Manual spot-check**

Run `npm run dev`, open `/scholarships`, switch to "All routes," and confirm all 5 new awards appear with the correct titles and values. Open each one's `/eligibility` page and confirm the questions render and can be answered manually (defaults come in Task 2 — for now, confirm the raw question flow works and produces a sensible `match`/`review`/`not-eligible` outcome for at least one full "yes" answer set per award).

- [ ] **Step 5: Commit**

```bash
git add app/lib/scholarship-profile.ts app/lib/scholarships-data.ts
git commit -m "Add 5 need-based static awards and a 2SLGBTQ+ eligibility option"
```

---

### Task 2: Profile-based auto-fill for the new awards

**Files:**
- Modify: `app/scholarships/page.tsx:104-109` (the `deriveStaticAnswers()` function's returned object)

**Interfaces:**
- Consumes: the 5 award ids and the `"2SLGBTQ+ student"` eligibility-group value from Task 1; `ScholarshipContext`'s existing fields (`eligibilityGroups`, `financialNeed`, `residency`, `studyStage`) from `app/lib/catalogue-matching.ts` (unchanged by this plan).

- [ ] **Step 1: Add the 5 new `deriveStaticAnswers` entries**

In `app/scholarships/page.tsx`, find:

```ts
    "athletic-awards": {
      student: stage === "current-undergrad" ? "yes" : "unsure",
      varsity: isVarsityAthlete ? "yes" : "unsure",
      academic: "unsure",
    },
  };
}
```

Replace with (the `athletic-awards` entry unchanged, followed by 5 new entries, then the closing `};`):

```ts
    "athletic-awards": {
      student: stage === "current-undergrad" ? "yes" : "unsure",
      varsity: isVarsityAthlete ? "yes" : "unsure",
      academic: "unsure",
    },
    "ontario-indigenous-bursary": {
      identify: context.eligibilityGroups?.includes("Indigenous student") ? "yes" : "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "ontario-first-generation-bursary": {
      firstGen: context.eligibilityGroups?.includes("First-generation university student") ? "yes" : "unsure",
      firstEntry: "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "bill-7-award": {
      identify: context.eligibilityGroups?.includes("2SLGBTQ+ student") ? "yes" : "unsure",
      firstProgram: "unsure",
      need: context.financialNeed ?? "unsure",
    },
    "telus-student-bursary": {
      enrolled: knownStage ? "yes" : "unsure",
      criticalNeed: context.financialNeed ?? "unsure",
    },
    "cnf-nursing-bursary": {
      nursing: "unsure",
      citizenship: context.residency === "international" ? "other" : context.residency === "canadian" || context.residency === "permanent-resident" ? context.residency : "unsure",
      progress: "unsure",
      need: context.financialNeed ?? "unsure",
    },
  };
}
```

`firstEntry`, `firstProgram`, `nursing`, and `progress` are deliberately left `"unsure"` — the design spec's rationale is that QScout has no reliable profile signal for any of these (see the Global Constraints section above for the `nursing` case specifically; `firstEntry`/`firstProgram` can't be distinguished from `studyStage` alone without risking a false default for a returning student in a first-entry program).

- [ ] **Step 2: Run build and lint**

Run: `npm run build`
Expected: succeeds, no type errors.

Run: `npm run lint`
Expected: same pre-existing warning count as before this task — no new warnings or errors.

- [ ] **Step 3: Manual verification**

Follow the design spec's manual verification steps 1-6 (`docs/superpowers/specs/2026-09-03-static-need-based-awards-design.md`):
1. Confirm "2SLGBTQ+ student" appears as a 7th Settings eligibility-group option.
2. Confirm all 5 new awards appear on `/scholarships`'s "All routes" tab.
3. With a profile including "Indigenous student," confirm the Ontario Indigenous Student Bursary's self-identification question pre-fills "Yes."
4. Repeat for "First-generation university student" → Ontario First Generation Bursary, and "2SLGBTQ+ student" → Bill 7 Award.
5. Confirm the Canadian Nurses Foundation Bursaries' nursing-program question starts unanswered regardless of profile.
6. Answer all questions on each of the 5 awards and confirm at least one `match` case and one `not-eligible` case behaves as designed per award.

- [ ] **Step 4: Commit**

```bash
git add app/scholarships/page.tsx
git commit -m "Auto-fill new static award answers from profile signals"
```
