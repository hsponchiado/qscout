import { buildIcsEvent } from "../app/lib/ics.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failures++;
    console.error(`FAIL: ${name}`);
  }
}

const input = { id: "catalogue:test-award", title: "Test Award", date: new Date(2027, 2, 15), sourceUrl: "https://example.com/award" };
const ics = buildIcsEvent(input);

check("starts with BEGIN:VCALENDAR", ics.startsWith("BEGIN:VCALENDAR"));
check("ends with END:VCALENDAR", ics.trim().endsWith("END:VCALENDAR"));
check("output has a trailing CRLF after END:VCALENDAR (untrimmed)", ics.endsWith("END:VCALENDAR\r\n"));
check("contains a VEVENT block", ics.includes("BEGIN:VEVENT") && ics.includes("END:VEVENT"));
check("has a VERSION field", ics.includes("VERSION:2.0"));
check("has a PRODID field", ics.includes("PRODID:"));
check("has a UID field", /UID:.+/.test(ics));
check("has a DTSTAMP field in the RFC 5545 UTC format", /DTSTAMP:\d{8}T\d{6}Z/.test(ics));
check("DTSTART is an all-day VALUE=DATE for March 15, 2027", ics.includes("DTSTART;VALUE=DATE:20270315"));
check("DTEND is the day after DTSTART (March 16), not the same day", ics.includes("DTEND;VALUE=DATE:20270316"));
check("SUMMARY includes the award title", ics.includes("Test Award"));
check("DESCRIPTION references the source URL", ics.includes("https://example.com/award"));
check("description explicitly says this is not an official confirmation", /not an official confirmation/i.test(ics));

const icsAgain = buildIcsEvent(input);
const uidFirst = ics.match(/UID:([^\r\n]+)/)?.[1];
const uidSecond = icsAgain.match(/UID:([^\r\n]+)/)?.[1];
check("the same input produces the same UID on repeated calls (deterministic, not random)", Boolean(uidFirst) && uidFirst === uidSecond);

const differentAward = buildIcsEvent({ ...input, id: "catalogue:other-award" });
const uidDifferent = differentAward.match(/UID:([^\r\n]+)/)?.[1];
check("a different award id produces a different UID", uidDifferent !== uidFirst);

// Month-end rollover: DTEND crossing into the next month must resolve correctly (April 1, not "March 32").
const endOfMonth = buildIcsEvent({ ...input, date: new Date(2027, 2, 31) });
check("DTEND correctly rolls over to the next month at a month boundary", endOfMonth.includes("DTEND;VALUE=DATE:20270401"));

const verifiedIcs = buildIcsEvent({ ...input, verified: true });
check("verified date says official page, not best-effort", verifiedIcs.includes("taken from the official page") && !verifiedIcs.includes("best-effort") && ics.includes("best-effort"));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
} else {
  console.log("\nAll checks passed.");
}
