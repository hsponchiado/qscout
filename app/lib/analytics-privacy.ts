// Pure PostHog before_send sanitiser. Supabase recovery links land on /reset-password with
// #access_token=…&refresh_token=… in the hash (and a PKCE link would use ?code=…), and
// PostHog's first $pageview records the full URL before Supabase clears it. Every event
// passes through here so no URL-shaped property can carry a credential.
type CaptureLike = { event: string; properties: Record<string, unknown>; $set?: Record<string, unknown>; $set_once?: Record<string, unknown> };

const SECRET_PARAMS = ["access_token", "refresh_token", "code", "token", "token_hash"];

export function stripUrlSecrets(value: string): string {
  if (!/^https?:\/\//i.test(value)) return value;
  try {
    const url = new URL(value);
    url.hash = "";
    for (const param of SECRET_PARAMS) url.searchParams.delete(param);
    return url.toString();
  } catch {
    return value.split("#")[0];
  }
}

function sanitiseBag(bag: Record<string, unknown> | undefined) {
  if (!bag) return;
  for (const [key, value] of Object.entries(bag)) {
    if (typeof value === "string") bag[key] = stripUrlSecrets(value);
  }
}

export function sanitiseAnalyticsEvent<T extends CaptureLike>(event: T | null): T | null {
  if (!event) return null;
  const pathname = String(event.properties.$pathname ?? "");
  const currentUrl = String(event.properties.$current_url ?? "");
  // Nothing on the reset page is worth measuring, and it is where the tokens arrive.
  if (pathname.startsWith("/reset-password") || /^https?:\/\/[^/]+\/reset-password/i.test(currentUrl)) return null;
  sanitiseBag(event.properties);
  sanitiseBag(event.$set);
  sanitiseBag(event.$set_once);
  return event;
}
