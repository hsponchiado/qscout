import type { EligibilityModel } from "../lib/catalogue-matching";

const requirementGroups = [
  { status: "confirmed", heading: "Confirmed" },
  { status: "unanswered", heading: "Still needed" },
  { status: "unmet", heading: "Not met" },
  { status: "cannot-assess", heading: "QScout can't check this" },
] as const;

/**
 * A catalogue award's requirements grouped by status, each with its published
 * wording collapsed behind "Show published wording". Used by the /scholarships detail panel; styled
 * by the global .scholarship-check-group rules. `likelyFit` false hides "Still needed": no questions are asked then.
 */
export default function RequirementGroups({ model, likelyFit, headingLevel = 3 }: { model: EligibilityModel; likelyFit: boolean; headingLevel?: 3 | 4 }) {
  const Heading = headingLevel === 4 ? "h4" : "h3";
  const shownEvidence = new Set<string>();
  return <>{requirementGroups.map(({ status, heading }) => {
    const items = model.requirements.filter((requirement) => requirement.status === status);
    if (items.length === 0 || (status === "unanswered" && !likelyFit)) return null;
    return <section className={`scholarship-check-group ${status}`} key={status} aria-label={heading}><Heading>{heading}</Heading><ul>{items.map((requirement) => {
      const firstUse = !shownEvidence.has(requirement.evidence);
      shownEvidence.add(requirement.evidence);
      return <li key={requirement.signal}>
        <b>{requirement.label}</b>
        {firstUse && <div className="scholarship-check-evidence"><details><summary>Show published wording</summary><p>{requirement.evidence}</p></details></div>}
      </li>;
    })}</ul></section>;
  })}</>;
}
