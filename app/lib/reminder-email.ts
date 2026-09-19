import type { CatalogueAward } from "./catalogue-matching";
import type { ApplicationStatus } from "./saved-scholarships";
import { getSiteUrl } from "./site-url";
import { buildUnsubscribeToken } from "./unsubscribe-token";

export type ReminderEmailInput = { userId: string; award: CatalogueAward; deadlineText: string; daysUntil: number; applicationStatus?: ApplicationStatus };

export function buildReminderEmail(input: ReminderEmailInput): { subject: string; html: string } {
  const { userId, award, deadlineText, daysUntil, applicationStatus } = input;
  const siteUrl = getSiteUrl();
  const unsubscribeUrl = `${siteUrl}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=reminders&s=${buildUnsubscribeToken(userId, "reminders")}`;
  const closesPhrase = daysUntil === 0 ? "closes today" : `closes in ${daysUntil} ${daysUntil === 1 ? "day" : "days"}`;
  const fromNowPhrase = daysUntil === 0 ? "today" : `${daysUntil} ${daysUntil === 1 ? "day" : "days"} from now`;
  const notStarted = applicationStatus === "not-started";
  const subject = notStarted ? `Still marked not started: ${award.title} ${closesPhrase}` : `Reminder: ${award.title} ${closesPhrase}`;
  const openingLine = notStarted
    ? `<p>Your application for <strong>${award.title}</strong> is still marked <strong>Not started</strong> in QScout. It has a published deadline of <strong>${deadlineText}</strong> — that's ${fromNowPhrase}.</p>`
    : `<p><strong>${award.title}</strong> has a published deadline of <strong>${deadlineText}</strong> — that's ${fromNowPhrase}.</p>`;
  const html = `
    <p>Hi,</p>
    ${openingLine}
    <p><a href="${award.sourceUrl}">View official page</a></p>
    <p><a href="${siteUrl}/scholarships?view=saved">Open your saved scholarships in QScout</a></p>
    <p>QScout is not affiliated with, endorsed by, or operated by Queen's University. This is guidance, not a final decision — always confirm details on the official page before applying.</p>
    <p style="font-size:11px;color:#888">Don't want these emails? <a href="${unsubscribeUrl}" style="color:#888">Unsubscribe</a> or manage all preferences in <a href="${siteUrl}/settings" style="color:#888">Settings</a>.</p>
  `.trim();
  return { subject, html };
}

export async function sendReminderEmail(to: string, input: ReminderEmailInput): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromAddress = process.env.REMINDER_EMAIL_FROM;
  if (!apiKey || !fromAddress) return false;
  const { subject, html } = buildReminderEmail(input);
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
