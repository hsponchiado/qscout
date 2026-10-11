import type { ReactNode } from "react";
import type { EligibilityModel, Requirement } from "../lib/catalogue-matching";

const requirementGroups = [
  { status: "confirmed", heading: "Confirmed" },
  { status: "unanswered", heading: "Still needed" },
  { status: "unmet", heading: "Not met" },
  { status: "cannot-assess", heading: "QScout can't check this" },
] as const;

// About one clause: the full sentence when short, else cut at the last comma/semicolon under 140 characters.
export function excerpt(sentence: string) {
  if (sentence.length <= 140) return sentence;
  const head = sentence.slice(0, 139);
  const clause = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "));
  return `${clause > 60 ? head.slice(0, clause) : head.replace(/\s+\S*$/, "")}…`;
}

/**
 * A catalogue award's requirements grouped by status, each with a short excerpt of the published
 * sentence (full wording collapsed). Shared by /eligibility (which slots a question into each
 * requirement via `renderExtra`) and the /scholarships detail panel. Styled by the global
 * .scholarship-check-group rules. `likelyFit` false hides "Still needed": no questions are asked then.
 * `collapseEvidence` hides the excerpt too, leaving only "Show published wording".
 */
export default function RequirementGroups({ model, likelyFit, renderExtra, headingLevel = 3, collapseEvidence = false }: { model: EligibilityModel; likelyFit: boolean; renderExtra?: (requirement: Requirement) => ReactNode; headingLevel?: 3 | 4; collapseEvidence?: boolean }) {
  const Heading = headingLevel === 4 ? "h4" : "h3";
  const shownEvidence = new Set<string>();
  return <>{requirementGroups.map(({ status, heading }) => {
    const items = model.requirements.filter((requirement) => requirement.status === status);
    if (items.length === 0 || (status === "unanswered" && !likelyFit)) return null;
    return <section className={`scholarship-check-group ${status}`} key={status} aria-label={heading}><Heading>{heading}</Heading><ul>{items.map((requirement) => {
      const firstUse = !shownEvidence.has(requirement.evidence);
      shownEvidence.add(requirement.evidence);
      const short = excerpt(requirement.evidence);
      return <li key={requirement.signal}>
        <b>{requirement.label}</b>
        {firstUse && collapseEvidence && <div className="scholarship-check-evidence"><details><summary>Show published wording</summary><p>{requirement.evidence}</p></details></div>}
        {firstUse && !collapseEvidence && <div className="scholarship-check-evidence">“{short}”{short !== requirement.evidence && <details><summary>Show published wording</summary><p>{requirement.evidence}</p></details>}</div>}
        {renderExtra?.(requirement)}
      </li>;
    })}</ul></section>;
  })}</>;
}
