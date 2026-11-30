import { createHash } from "node:crypto";

/**
 * Shared secret for the internal "autopilot tick" address, so nobody on the internet can trigger runs.
 * Derived from the service-role key (already on every server), so there's no extra setting to manage.
 */
export function autopilotTickToken() {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  return base ? createHash("sha256").update(`jobpilot-autopilot-tick:${base}`).digest("hex") : "";
}
