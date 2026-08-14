import type { CatalogueAward } from "./catalogue-matching";

export type ReminderEmailInput = { award: CatalogueAward; deadlineText: string; daysUntil: number };

export function buildReminderEmail(input: ReminderEmailInput): { subject: string; html: string } {
  const { award, deadlineText, daysUntil } = input;
  const dayWord = daysUntil === 1 ? "day" : "days";
  const siteUrl = process.env.SITE_URL ?? "http://localhost:3000";
  const subject = `Reminder: ${award.title} closes in ${daysUntil} ${dayWord}`;
  const html = `
    <p>Hi,</p>
    <p><strong>${award.title}</strong> has a published deadline of <strong>${deadlineText}</strong> — that's ${daysUntil} ${dayWord} from now.</p>
    <p><a href="${award.sourceUrl}">View official page</a></p>
    <p><a href="${siteUrl}/scholarships?view=saved">Open your saved scholarships in QScout</a></p>
    <p>QScout is not affiliated with, endorsed by, or operated by Queen's University. This is guidance, not a final decision — always confirm details on the official page before applying.</p>
    <p>Don't want these emails? Turn them off any time in <a href="${siteUrl}/settings">Settings</a>.</p>
  `.trim();
  return { subject, html };
}

export async function sendReminderEmail(to: string, input: ReminderEmailInput): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromAddress = process.env.REMINDER_EMAIL_FROM;
  if (!apiKey || !fromAddress) return false;
  const { subject, html } = buildReminderEmail(input);
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: fromAddress, to, subject, html }),
  });
  return response.ok;
}
