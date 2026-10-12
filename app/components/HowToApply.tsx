import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { applicationTypeLabel, type HowToApply as HowToApplyModel, routeNoteText, type RouteContext } from "../lib/application-guide";

// Shared by /eligibility and the scholarship cards; styled by the global .how-to-apply rules.
export default function HowToApply({ guide, showDocuments = true, routeInfo, hideType = false }: { guide: HowToApplyModel; showDocuments?: boolean; routeInfo?: RouteContext | null; hideType?: boolean }) {
  return <div className="how-to-apply">
    {!hideType && <p className="how-to-apply-type"><b>{applicationTypeLabel[guide.type]}</b></p>}
    {routeInfo && <RouteNote info={routeInfo} />}
    {guide.steps.length > 0 && <ol>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol>}
    {showDocuments && guide.documents.length > 0 && <>
      <h4>What you’ll need</h4>
      <ul>{guide.documents.map((item) => <li key={item.label}><b>{item.label}</b>{item.evidence && <small>Published wording: “{item.evidence}”</small>}</li>)}</ul>
    </>}
    <p className="how-to-apply-next"><b>Next:</b> {guide.nextAction}. <a href={guide.destination.url} target="_blank" rel="noreferrer">{guide.destination.label} <ExternalLink size={12} /></a></p>
  </div>;
}

function RouteNote({ info }: { info: RouteContext }) {
  const { route, others } = info;
  const bursary = route.id === "general-bursary-solus";
  const n = others.length;
  const { text, published } = routeNoteText(info);
  return <div className="how-to-apply-route">
    {published && <p>Published wording: “{published}”</p>}
    <p>{text}</p>
    {n > 0 && <details><summary>{bursary ? "Named general bursaries" : "Other awards using this form"} ({n})</summary>
      <ul>{others.map((o) => <li key={o.id}><Link href={`/scholarships?highlight=${encodeURIComponent(o.id)}&highlightKind=catalogue`}>{o.title}</Link></li>)}</ul>
    </details>}
  </div>;
}
