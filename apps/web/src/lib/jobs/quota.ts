import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adzunaConfigured, jsearchConfigured, type ApiQuota } from "@jobpilot/jobs";

/** Per-user limit: protects the shared free API quotas from one person using them all. */
export const MAX_SEARCHES_PER_HOUR = 6;

/** JSearch free "Basic" plan size, used until JSearch tells us the real number. */
const JSEARCH_DEFAULT_LIMIT = 200;

export interface QuotaSnapshot {
  user: { limit: number; used: number; remaining: number; nextFreeAt: string | null };
  jsearch: { configured: boolean; limit: number | null; remaining: number | null; resetAt: string | null; updatedAt: string | null; exhausted: boolean };
  adzuna: { configured: boolean; usedToday: number };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Reads everything needed to show limits before a search.
 * `db` can be the user's client (RLS lets users read their own searches and the shared quotas).
 */
export async function getQuotaSnapshot(db: SupabaseClient, userId: string): Promise<QuotaSnapshot> {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const [{ data: recent }, { data: quotas }] = await Promise.all([
    db.from("job_searches").select("created_at").eq("user_id", userId).gte("created_at", since).order("created_at", { ascending: true }),
    db.from("api_quotas").select("provider, limit_total, remaining, used_today, usage_day, reset_at, updated_at"),
  ]);

  const used = recent?.length ?? 0;
  // the oldest search in the window "expires" one hour after it ran
  const nextFreeAt = used >= MAX_SEARCHES_PER_HOUR && recent?.[0] ? new Date(new Date(recent[0].created_at).getTime() + 3600_000).toISOString() : null;

  const js = quotas?.find((q) => q.provider === "jsearch");
  const az = quotas?.find((q) => q.provider === "adzuna");
  const jsResetPassed = js?.reset_at ? new Date(js.reset_at).getTime() < Date.now() : false;

  return {
    user: { limit: MAX_SEARCHES_PER_HOUR, used, remaining: Math.max(0, MAX_SEARCHES_PER_HOUR - used), nextFreeAt },
    jsearch: {
      configured: jsearchConfigured(),
      limit: js?.limit_total ?? (jsearchConfigured() ? JSEARCH_DEFAULT_LIMIT : null),
      // once the reset time has passed, the old "0 left" no longer applies
      remaining: jsResetPassed ? null : (js?.remaining ?? null),
      resetAt: js?.reset_at ?? null,
      updatedAt: js?.updated_at ?? null,
      exhausted: !jsResetPassed && js?.remaining === 0,
    },
    adzuna: { configured: adzunaConfigured(), usedToday: az && az.usage_day === today() ? az.used_today : 0 },
  };
}

/** Save the latest quota JSearch reported (admin client: shared, server-written table). */
export async function recordJSearchQuota(admin: SupabaseClient, quota: ApiQuota) {
  await admin.from("api_quotas").upsert({
    provider: "jsearch",
    limit_total: quota.limit,
    remaining: quota.remaining,
    reset_at: quota.resetAt?.toISOString() ?? null,
    updated_at: new Date().toISOString(),
  });
}

/** Count Adzuna calls per day (Adzuna doesn't report remaining quota). */
export async function recordAdzunaCalls(admin: SupabaseClient, calls: number) {
  if (calls <= 0) return;
  const { data } = await admin.from("api_quotas").select("used_today, usage_day").eq("provider", "adzuna").maybeSingle();
  const sameDay = data?.usage_day === today();
  await admin.from("api_quotas").upsert({
    provider: "adzuna",
    used_today: (sameDay ? data!.used_today : 0) + calls,
    usage_day: today(),
    updated_at: new Date().toISOString(),
  });
}
