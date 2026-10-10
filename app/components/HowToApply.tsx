import { ExternalLink } from "lucide-react";
import { applicationTypeLabel, type HowToApply as HowToApplyModel } from "../lib/application-guide";

// Shared by /eligibility and the scholarship cards; styled by the global .how-to-apply rules.
export default function HowToApply({ guide, showDocuments = true }: { guide: HowToApplyModel; showDocuments?: boolean }) {
  return <div className="how-to-apply">
    <p className="how-to-apply-type"><b>{applicationTypeLabel[guide.type]}</b></p>
    {guide.steps.length > 0 && <ol>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol>}
    {showDocuments && guide.documents.length > 0 && <>
      <h4>What you’ll need</h4>
      <ul>{guide.documents.map((item) => <li key={item.label}><b>{item.label}</b>{item.evidence && <small>Published wording: “{item.evidence}”</small>}</li>)}</ul>
    </>}
    <p className="how-to-apply-next"><b>Next:</b> {guide.nextAction}. <a href={guide.destination.url} target="_blank" rel="noreferrer">{guide.destination.label} <ExternalLink size={12} /></a></p>
  </div>;
}
