import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Server-only: uses the service-role key, which bypasses Row Level Security.
// Never import this file from a "use client" component or any code that
// could end up in a browser bundle.
let client: SupabaseClient | null | undefined;

export function getSupabaseAdminClient() {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  client = url && serviceRoleKey
    ? createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
    : null;
  return client;
}
