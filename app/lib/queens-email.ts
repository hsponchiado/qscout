// Sign-up is for Queen's students only: the form adds this domain, and /api/auth/send-otp re-checks
// it so the rule can't be skipped by calling the route directly.
export const QUEENSU_SUFFIX = "@queensu.ca";

// Letters, digits, dots, hyphens, underscores, plus; starting and ending with a letter or digit.
const QUEENS_EMAIL = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@queensu\.ca$/i;

export function isQueensEmail(email: string): boolean {
  return QUEENS_EMAIL.test(email.trim()) && !email.includes("..");
}
