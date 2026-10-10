function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

function formatIcsDate(date: Date): string {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function formatIcsTimestamp(date: Date): string {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

// Escapes text per RFC 5545 section 3.3.11 (commas, semicolons, backslashes, newlines).
function escapeIcsText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\r\n|\r|\n/g, "\\n");
}

export type IcsEventInput = { id: string; title: string; date: Date; sourceUrl: string; /** Date was read from the official page, not extracted from description text. */ verified?: boolean };

export function buildIcsEvent(input: IcsEventInput): string {
  const { id, title, date, sourceUrl, verified } = input;
  const start = formatIcsDate(date);
  const end = formatIcsDate(addDays(date, 1));
  const description = escapeIcsText(
    verified
      ? `Deadline taken from the official page. Always confirm the current dates on the official page: ${sourceUrl}`
      : `QScout's best-effort deadline, extracted from this award's published description -- not an official confirmation. Always confirm the real deadline on the official page: ${sourceUrl}`
  );
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//QScout//Deadline Export//EN",
    "BEGIN:VEVENT",
    `UID:${escapeIcsText(id)}@qscout.app`,
    `DTSTAMP:${formatIcsTimestamp(new Date())}`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${escapeIcsText(`QScout: ${title} — deadline`)}`,
    `DESCRIPTION:${description}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}

// Browser-only: triggers a download of a single-event .ics file.
export function downloadDeadlineIcs(input: IcsEventInput) {
  const ics = buildIcsEvent(input);
  const blob = new Blob([ics], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${input.id.replace(/[^a-z0-9]+/gi, "-")}-deadline.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
