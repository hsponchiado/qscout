import type { UnsubscribeType } from "./unsubscribe-token";

export const COLUMN_BY_TYPE: Record<UnsubscribeType, string> = {
  reminders: "deadline_reminders_enabled",
  nudges: "profile_nudge_emails_enabled",
};
