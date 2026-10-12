export type PendingSave = { kind: "static" | "catalogue"; id: string };
export type PostAuth = { next: string; save: PendingSave | null };

/** Same-origin relative path only: "/x" yes; "//x", "/\x", "https://x", "javascript:" no. */
export function safeNext(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f]/.test(value)) return null;
  return value;
}

/** Reads `?next=` and optional `?save=<kind>:<id>`. A save without a valid next is ignored. */
export function parsePostAuth(search: string): PostAuth | null {
  const params = new URLSearchParams(search);
  const next = safeNext(params.get("next"));
  if (!next) return null;
  const m = /^(static|catalogue):([\w.-]{1,120})$/.exec(params.get("save") ?? "");
  return { next, save: m ? { kind: m[1] as PendingSave["kind"], id: m[2] } : null };
}

/**
 * Sign-in link that returns to the award (highlighted) and completes the save afterwards.
 * `openPanel` (saving from the detail panel) also brings back `&award=<kind>:<id>` so the panel reopens.
 */
export function saveSignInHref(kind: PendingSave["kind"], id: string, openPanel = false): string {
  const next = `/scholarships?highlight=${encodeURIComponent(id)}&highlightKind=${kind}${openPanel ? `&award=${encodeURIComponent(`${kind}:${id}`)}` : ""}`;
  return `/?next=${encodeURIComponent(next)}&save=${kind}:${encodeURIComponent(id)}`;
}

/**
 * Signed-out "View details": signing in (or creating an account with `signUp`) returns to the award
 * with its detail panel open. No save is performed.
 */
export function detailSignInHref(kind: PendingSave["kind"], id: string, signUp = false): string {
  const next = `/scholarships?highlight=${encodeURIComponent(id)}&highlightKind=${kind}&award=${encodeURIComponent(`${kind}:${id}`)}`;
  return `/?next=${encodeURIComponent(next)}${signUp ? "&auth=sign-up" : ""}`;
}
