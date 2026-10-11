// Run with: npx tsx scripts/check-tracker.mts — plain `node` cannot resolve the extensionless
// "./deadline" import app/lib/tracker.ts uses (same reason as scripts/check-home-actions.mts).
import { applicationTasks, taskProgress, draftingTips, groupByMonth, stageOf, trackerRows, type TrackerAwardInput } from "../app/lib/tracker.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}

function award(overrides: Partial<TrackerAwardInput>): TrackerAwardInput {
  return { kind: "catalogue", id: "x", status: "not-started", title: "Award", deadlineText: null, officialUrl: "https://example.com", description: [], materials: [], guide: { type: "application", documents: [] }, strongMatch: false, ...overrides };
}

const oct5 = new Date(2026, 9, 5);

check("stageOf: not-started -> to-apply", stageOf("not-started") === "to-apply");
check("stageOf: in-progress -> drafting", stageOf("in-progress") === "drafting");
check("stageOf: submitted -> submitted", stageOf("submitted") === "submitted");
check("stageOf: awarded and not-awarded -> result", stageOf("awarded") === "result" && stageOf("not-awarded") === "result");

const rows = trackerRows([
  award({ id: "minkler", title: "Minkler", deadlineText: "1 October" }),
  award({ id: "lorimer", title: "Lorimer", deadlineText: "1 October", status: "submitted" }),
  award({ id: "asus", title: "ASUS", deadlineText: "30 April" }),
  award({ id: "clarkson", title: "Clarkson", deadlineText: "1 February", status: "in-progress" }),
  award({ id: "undated", title: "Undated", deadlineText: null }),
], oct5);
const byId = Object.fromEntries(rows.map((row) => [row.id, row]));

check("missed: passed deadline while still to apply", byId.minkler.missed && !byId.minkler.open);
check("missed: passed deadline after submitting is not missed", !byId.lorimer.missed);
check("missed: future deadline is open, not missed", !byId.clarkson.missed && byId.clarkson.open);
check("missed: an automatic award past its deadline is never missed", !trackerRows([award({ id: "auto", deadlineText: "1 October", guide: { type: "automatic", documents: [] } })], oct5)[0].missed);
check("missed: no deadline is never missed or open", !byId.undated.missed && !byId.undated.open);
check("deadline: passed date is not rolled forward to next year", byId.minkler.deadline?.getFullYear() === 2026);
check("deadline: spring deadline falls in the next calendar year", byId.asus.deadline?.getFullYear() === 2027);
check("order: chronological, undated last", rows.map((row) => row.id).join(",") === "lorimer,minkler,clarkson,asus,undated");

const groups = groupByMonth(rows, oct5);
check("groups: one per month plus undated", groups.map((g) => g.label).join("|") === "October 2026|February 2027|April 2027|No deadline found");
check("groups: current month is not past", groups[0].past === false);
check("groups: earlier month is past", groupByMonth(rows, new Date(2026, 10, 20))[0].past === true);
check("groups: undated group is last", groups[groups.length - 1].key === "undated");

const tips = draftingTips(["reference", "unknown-id"]);
check("tips: material-specific tip comes first", tips[0].includes("referees"));
check("tips: unknown material ids are ignored, general tips follow", tips.length === 5);
check("tips: no materials still gives general tips", draftingTips([]).length === 4);

const app = { type: "application", documents: [{ label: "Transcript" }, { label: "Reference letter" }, { label: "Personal statement" }] } as const;
check("tasks: one per document then submit", applicationTasks(app).map((t) => t.label).join("|") === "Transcript|Reference letter|Personal statement|Submit your application");
check("tasks: nomination ends with confirm nomination", applicationTasks({ type: "nomination", documents: [] }).map((t) => t.label).join() === "Confirm your nomination with your faculty");
check("tasks: unknown keeps documents plus check official page", applicationTasks({ type: "unknown", documents: [{ label: "Transcript" }] }).map((t) => t.label).join("|") === "Transcript|Check the official page for how to apply");
check("tasks: unknown with no documents still has one task", applicationTasks({ type: "unknown", documents: [] }).length === 1);
const auto = taskProgress({ type: "automatic", documents: [] }, "not-started", true, []);
check("automatic: complete, never missed", auto.complete && !auto.missed && auto.done === 1 && auto.total === 1 && auto.summary.startsWith("All"));
const p0 = taskProgress(app, "not-started", false, []);
check("progress: next is first document, 0 of 4", p0.next?.label === "Transcript" && p0.summary === "Next: Transcript · 0 of 4 done");
const p1 = taskProgress(app, "in-progress", false, ["doc:Transcript"]);
check("progress: tick advances next", p1.done === 1 && p1.summary === "Next: Reference letter · 1 of 4 done");
check("progress: ticking submit task alone does not mark stage submitted", taskProgress(app, "in-progress", false, ["submit"]).done === 1);
const ps = taskProgress(app, "submitted", false, ["doc:Transcript"]);
check("progress: submitted stage counts the submit task", ps.done === 2 && ps.submitDone && ps.next?.label === "Reference letter");
check("progress: awarded stage counts submit too", taskProgress(app, "awarded", false, []).submitDone);
const pm = taskProgress(app, "not-started", true, ["doc:Transcript"]);
check("missed: closed and not submitted shows Missed", pm.missed && pm.summary.startsWith("Missed"));
check("missed: closed but submitted is not missed", !taskProgress(app, "submitted", true, []).missed);
const all = taskProgress(app, "submitted", true, ["doc:Transcript", "doc:Reference letter", "doc:Personal statement"]);
check("progress: everything done is complete", all.complete && all.summary === "All 4 done");
const src = (await import("node:fs")).readFileSync(new URL("../app/lib/profile.ts", import.meta.url), "utf8");
check("local data: checklist key registered for sign-out/ownership clearing", /APPLICATION_CHECKLIST_KEY = "qscout-application-checklist"/.test(src) && /LOCAL_SCHOLARSHIP_DATA_KEYS: readonly string\[\] = \[[^\]]*APPLICATION_CHECKLIST_KEY/.test(src));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
