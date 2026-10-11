// Run with: npx tsx scripts/check-application-guide.mts
// Fixtures are real sentences from the live catalogue (qscout.vercel.app/api/scholarships, fetched 2026-10-10).
import { applicationType, howToApply, applicationRoute, routeGroups, routeContext, GENERAL_BURSARY_QUOTE, routeNoteText, GENERIC_SOURCE_URL } from "../app/lib/application-guide.ts";
import { scholarships } from "../app/lib/scholarships-data.ts";
import type { CatalogueAward } from "../app/lib/catalogue-matching.ts";

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS: ${name}`);
  else { failures++; console.error(`FAIL: ${name}`); }
}

const award = (details: string, applicationRequired = true): CatalogueAward => ({
  id: "t", section: "S", title: "T", details, sourceUrl: "https://www.queensu.ca/x#frag", sourceLabel: "Src", applicationRequired,
});

// automatic: the parser flags awards from the "no application" page sections.
check("automatic", applicationType(award("Awarded for general proficiency.", false)) === "automatic");
check("automatic has no steps/docs", howToApply(award("Awarded for general proficiency.", false)).steps.length === 0);

// nomination (real: Mark Pettit, Fred Lamble, Norman Rogers, Margaret Hooey)
check("nomination forms", applicationType(award("Nomination forms are available from the Department of Mechanical Engineering and must be submitted to the Department by 15 April.")) === "nomination");
check("nominations submitted", applicationType(award("Nominations should be submitted to the School of Kinesiology and Health Studies by a date to be announced each year.")) === "nomination");
check("nomination letters beside separate-form sentence", applicationType(award("Nomination letters should be submitted to the Office of the Registrar, Financial Aid and Awards by 1 February. To apply please submit an Awards with Separate Application form.")) === "nomination");

// application (real: Stitt, Strive, Dyer, Atherton, Atkinson)
check("to apply, submit form", applicationType(award("Competitive poems must be submitted to the Associate University Registrar (Financial Aid and Awards) by 1 February. To apply please submit an Awards with Separate Application form.")) === "application");
check("application beats nominated", applicationType(award("To apply, submit a letter of application, resume, and no more than three letters of reference to the Associate University Registrar (Financial Aid and Awards) by 1 February. Candidates can also be nominated and must provide the same information.")) === "application");
check("letters of application to departments", applicationType(award("Letters of application must be submitted by 15 April to the Heads of the Department of Chemical Engineering or Chemistry who will then forward nominations to their respective Scholarship Committee.")) === "application");
check("applications should be made", applicationType(award("Applications should be made by March 31 to the Advisor for Engineering Physics, who will make the nominations on behalf of the Department.")) === "application");

// unknown: application-required section but no instruction or nomination wording.
check("unknown", applicationType(award("Established by a bequest and awarded on the basis of financial need.")) === "unknown");

// steps come only from published sentences
const strive = howToApply(award("To apply, submit a letter of application, resume, and no more than three letters of reference to the Associate University Registrar (Financial Aid and Awards) by 1 February."));
check("steps quoted from text", strive.steps.length === 1 && strive.steps[0].startsWith("To apply, submit a letter"));
check("documents carry evidence", strive.documents.some((d) => d.label === "Resume or CV" && !!d.evidence));
check("catalogue destination keeps fragment", strive.destination.url === "https://www.queensu.ca/x#frag");
const bare = howToApply(award("Established by a bequest and awarded on the basis of financial need."));
check("no invented steps", bare.steps.length === 0 && !bare.verified);
check("default next action", bare.nextAction === "Open the official page for application instructions");

// descriptive sentences are not steps
const desc = howToApply(award("Recipients are chosen from submitted portfolios. Selection is made by the committee from submitted applications."));
check("recipient/selection sentences are not steps", desc.steps.length === 0);
const imperative = howToApply(award("Submit your portfolio to the selection committee by March 1."));
check("imperative mentioning selection is still a step", imperative.steps.length === 1 && imperative.type === "application");
check("recipient-subject sentence is not a step", howToApply(award("Recipients are selected by the committee. Winners will be chosen in May.")).steps.length === 0);
const bill7 = scholarships.find((s) => s.id === "bill-7-award")!;
check("static without steps surfaces application text", howToApply(bill7).steps[0] === bill7.application && !howToApply(bill7).verified);
check("automatic static has no application-text step", howToApply(scholarships.find((s) => s.id === "automatic-awards")!).steps.length === 0);
check("no double period in next action", !howToApply(award("x", false)).nextAction.endsWith("."));

// static: General Bursary verified facts
const gb = scholarships.find((s) => s.id === "general-bursary")!;
const g = howToApply(gb);
check("general bursary destination", g.destination.url === "https://www.queensu.ca/registrar/financial-aid/application-required/current-students/general-bursary");
check("general bursary SOLUS steps", g.steps[0].includes("SOLUS") && g.steps[1].includes("Online Award Applications"));
check("general bursary deadlines", g.steps[2].includes("October 31") && g.steps[2].includes("February 15") && g.steps[2].includes("August 4"));
check("general bursary type", g.type === "application" && g.verified);
check("automatic static", applicationType(scholarships.find((s) => s.id === "automatic-awards")!) === "automatic");
check("athletic static unknown", applicationType(scholarships.find((s) => s.id === "athletic-awards")!) === "unknown");

// static awards without a verified page stay on the generic page; unverified ones have no steps
for (const s of scholarships) {
  const h = howToApply(s);
  if (!s.sourceUrl) check(`${s.id} generic label`, h.destination.url === GENERIC_SOURCE_URL && h.destination.label === "Queen’s Scholarships & Awards page");
  if (!s.steps && s.applicationType !== "automatic") check(`${s.id} steps are its published application text`, h.steps.length === 1 && h.steps[0] === s.application);
}

// Shared routes (fixtures: real sentences; live counts read-only from the deployed catalogue)
const formAward = (id: string) => ({ ...award("Founded by the late James H. Stitt, Q.C. Open to all undergraduate students. To apply please submit an Awards with Separate Application form."), id, title: id });
const named = { ...award("The terms for this award are cross listed with Named General Bursaries, open to Students in Any Faculty and School."), id: "n1", title: "N1" };
const nn = routeNoteText(routeContext(named, routeGroups([named, { ...named, id: "n2" }]))!);
check("named bursary note omits verified GB quote", !nn.text.includes(GENERAL_BURSARY_QUOTE) && !nn.text.includes("automatically be considered"));
check("named bursary note shows its own sentence", !!nn.published?.includes("cross listed with Named General Bursaries"));
check("static GB note keeps verified quote", routeNoteText(routeContext(gb, routeGroups([named]))!).text.includes(GENERAL_BURSARY_QUOTE));
check("named bursary type is unknown (Check the official page), note is context only", applicationType(named) === "unknown");
check("form route detected", applicationRoute(formAward("a"))?.id === "awards-separate-application-form");
check("form route quotes published sentence", applicationRoute(formAward("a"))!.sourceQuote.includes("Awards with Separate Application form"));
check("named bursary route", applicationRoute(named)?.id === "general-bursary-solus" && applicationRoute(named)!.sourceQuote.includes("Named General Bursaries"));
check("no route wording -> null", applicationRoute(award("Established by a bequest and awarded on the basis of financial need.")) === null);
check("static non-bursary -> null", applicationRoute(scholarships.find((s) => s.id === "bill-7-award")!) === null);
check("General Bursary relationship", applicationRoute(gb)?.sourceQuote === GENERAL_BURSARY_QUOTE && applicationRoute(gb)!.explanation.includes("changes only the award’s name, not its value"));
const grouped = routeGroups([formAward("a"), formAward("b"), award("Plain.")]);
check("group of 2 kept", grouped.get("awards-separate-application-form")?.length === 2);
check("group of 1 dropped", routeGroups([formAward("a"), award("Plain.")]).size === 0);
check("routeContext excludes self", routeContext(formAward("a"), routeGroups([formAward("a"), formAward("b")]))!.others.map((o) => o.id).join() === "b");
check("routeContext null for lone form award", routeContext(formAward("a"), routeGroups([formAward("a")])) === null);
check("General Bursary context lists named bursaries", routeContext(gb, routeGroups([named, { ...named, id: "n2" }]))!.others.length === 2);

// Live production checks are opt-in so the default run stays offline: QSCOUT_LIVE_CHECKS=1 npx tsx ...
if (process.env.QSCOUT_LIVE_CHECKS === "1") try {
  const live: CatalogueAward[] = (await (await fetch("https://qscout.vercel.app/api/scholarships")).json()).scholarships;
  const g = routeGroups(live);
  console.log(`live: ${live.length} awards; form=${g.get("awards-separate-application-form")?.length ?? 0}, named-bursary=${g.get("general-bursary-solus")?.length ?? 0}`);
  check("live: form group exists", (g.get("awards-separate-application-form")?.length ?? 0) >= 2);
  check("live: every route has published quote", live.every((a) => { const r = applicationRoute(a); return !r || a.details.includes(r.sourceQuote); }));
  check("live: non-route awards exist", live.some((a) => applicationRoute(a) === null));
} catch (e) { console.warn(`live catalogue unreachable, skipped: ${e}`); }
else console.log("live catalogue checks skipped (set QSCOUT_LIVE_CHECKS=1 to run)");

if (failures > 0) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log("All application-guide checks passed");
