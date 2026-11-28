import { createBrowserClient } from "@supabase/ssr";

/**
 * Supabase client for code running IN THE BROWSER ("use client" components).
 * Uses only the public publishable key; Row Level Security protects the data.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
