import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * ADMIN Supabase client: uses the SECRET key, which BYPASSES Row Level Security.
 * Only for trusted server code that must touch data users can't (e.g. the encrypted
 * credential vault). Always filter by the logged-in user's id yourself.
 * "server-only" makes the build fail if this is ever imported into browser code.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
}
