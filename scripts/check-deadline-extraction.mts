import { extractDeadline, deadlineSortKey, isDeadlinePassed, resolveDeadlineDate } from "../app/lib/deadline.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

// extractDeadline: existing month-before-day order still works.
check(
  "extractDeadline: month-before-day",
  extractDeadline("Applications must be received by the committee. Deadline: March 31.") === "March 31"
);

// extractDeadline: new day-before-month order.
check(
  "extractDeadline: day-before-month",
  extractDeadline("Nominations must be submitted no later than 31 March.") === "31 March"
);

// extractDeadline: new "prior to" trigger phrase.
check(
  "extractDeadline: 'prior to' trigger",
  extractDeadline("Applications should be made prior to 15 February to the Department.") === "15 February"
);

// extractDeadline: new "before" trigger phrase.
check(
  "extractDeadline: 'before' trigger",
  extractDeadline("Nomination letters should be sent before 15 April.") === "15 April"
);

// extractDeadline: day-before-month with ordinal suffix.
check(
  "extractDeadline: day-before-month with ordinal suffix",
  extractDeadline("Applications should be submitted prior to 31st March.") === "31st March"
);

// extractDeadline: when both patterns match, the earlier-in-text date wins, not whichever
// pattern happens to be tried first.
check(
  "extractDeadline: earlier-in-text date wins over later pattern-order match",
  extractDeadline(
    "Applications are due no later than 31 March. Renewable by September 1 of the following year."
  ) === "31 March"
);

// extractDeadline: an establishment-date month mention must NOT match (no trigger word precedes it).
check(
  "extractDeadline: establishment date is not a deadline",
  extractDeadline("Established in February 2015 by the Queen's Dance Club and awarded annually.") === null
);

// deadlineSortKey: month-before-day and day-before-month forms of the same date produce the same key.
check(
  "deadlineSortKey: month-day and day-month agree",
  deadlineSortKey("march 31") === deadlineSortKey("31 march")
);

// deadlineSortKey: day-before-month with ordinal suffix produces same key as without.
check(
  "deadlineSortKey: ordinal suffix doesn't affect sort key",
  deadlineSortKey("31st march") === deadlineSortKey("31 march")
);

// deadlineSortKey: no date still sorts last.
check("deadlineSortKey: null is Infinity", deadlineSortKey(null) === Infinity);

// resolveDeadlineDate: a date later this year resolves to this year.
const fromAug1_2026 = new Date(2026, 7, 1); // August 1, 2026
const decDeadline = resolveDeadlineDate("December 1", fromAug1_2026);
check(
  "resolveDeadlineDate: later-this-year date resolves to this year",
  decDeadline !== null && decDeadline.getFullYear() === 2026 && decDeadline.getMonth() === 11 && decDeadline.getDate() === 1
);

// resolveDeadlineDate: a date already passed this year rolls to next year.
const marDeadline = resolveDeadlineDate("31 March", fromAug1_2026);
check(
  "resolveDeadlineDate: already-passed date rolls to next year",
  marDeadline !== null && marDeadline.getFullYear() === 2027 && marDeadline.getMonth() === 2 && marDeadline.getDate() === 31
);

// resolveDeadlineDate: day-before-month with ordinal suffix resolves correctly.
const marDeadlineOrdinal = resolveDeadlineDate("31st March", fromAug1_2026);
check(
  "resolveDeadlineDate: ordinal suffix in day-before-month works",
  marDeadlineOrdinal !== null && marDeadlineOrdinal.getFullYear() === 2027 && marDeadlineOrdinal.getMonth() === 2 && marDeadlineOrdinal.getDate() === 31
);

// resolveDeadlineDate: unparseable text returns null.
check("resolveDeadlineDate: unparseable text returns null", resolveDeadlineDate("rolling admissions", fromAug1_2026) === null);

// isDeadlinePassed: academic-year cycle (Sept-Aug), never rolled forward.
const oct5_2026 = new Date(2026, 9, 5);
check("isDeadlinePassed: 1 October seen on Oct 5 is passed (F. W. Minkler case)", isDeadlinePassed("1 October", oct5_2026));
check("isDeadlinePassed: deadline day itself is not passed", !isDeadlinePassed("October 5", oct5_2026));
check("isDeadlinePassed: 1 February later this academic year is open", !isDeadlinePassed("1 February", oct5_2026));
check("isDeadlinePassed: 1 February seen in June is passed", isDeadlinePassed("1 February", new Date(2027, 5, 10)));
check("isDeadlinePassed: reopens on September 1", !isDeadlinePassed("1 February", new Date(2027, 8, 1)));
check("isDeadlinePassed: null or unparseable text is never passed", !isDeadlinePassed(null, oct5_2026) && !isDeadlinePassed("rolling admissions", oct5_2026));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
