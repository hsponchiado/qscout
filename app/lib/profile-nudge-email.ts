import type { CatalogueAward } from "./catalogue-matching";
import { getSiteUrl } from "./site-url";
import { buildUnsubscribeToken } from "./unsubscribe-token";

export type ProfileNudgeEmailInput = { userId: string; quickWins: CatalogueAward[] };

export function buildProfileNudgeEmail(input: ProfileNudgeEmailInput): { subject: string; html: string } {
  const { userId, quickWins } = input;
  const siteUrl = getSiteUrl();
  const unsubscribeUrl = `${siteUrl}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=nudges&s=${buildUnsubscribeToken(userId, "nudges")}`;
  const count = quickWins.length;
  const subject = `${count} scholarship${count === 1 ? "" : "s"} close to a match on QScout`;
  const listItems = quickWins.slice(0, 5).map((award) => `<li><a href="${siteUrl}/eligibility?kind=catalogue&id=${encodeURIComponent(award.id)}">${award.title}</a></li>`).join("\n    ");
  const html = `
    <p>Hi,</p>
    <p>You have <strong>${count}</strong> scholarship${count === 1 ? "" : "s"} that ${count === 1 ? "is" : "are"} close to becoming a strong match — just a couple more questions to answer:</p>
    <ul>
    ${listItems}
    </ul>
    <p><a href="${siteUrl}/scholarships">Open QScout</a></p>
    <p>QScout is not affiliated with, endorsed by, or operated by Queen's University. This is guidance, not a final decision — always confirm details on the official page before applying.</p>
    <p style="font-size:11px;color:#888">Don't want these emails? <a href="${unsubscribeUrl}" style="color:#888">Unsubscribe</a> or manage all preferences in <a href="${siteUrl}/settings" style="color:#888">Settings</a>.</p>
  `.trim();
  return { subject, html };
}

export async function sendProfileNudgeEmail(to: string, input: ProfileNudgeEmailInput): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromAddress = process.env.REMINDER_EMAIL_FROM;
  if (!apiKey || !fromAddress) return false;
  const { subject, html } = buildProfileNudgeEmail(input);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromAddress, to, subject, html }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
