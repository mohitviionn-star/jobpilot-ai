import { ConnectorError, type AccountInfo } from "../types";

/**
 * Hunter.io: the user brings their own API key (hunter.io → API → API keys).
 * The key goes in the `X-API-KEY` header (never in the URL, so it can't leak into logs).
 * Docs: https://hunter.io/api-documentation/v2
 *
 * JobPilot's rule: an email is only used for a draft when Hunter's VERIFIER says "valid".
 * "accept_all" (catch-all server) and "unknown" are NOT good enough. We never guess.
 */

const BASE = "https://api.hunter.io/v2";

export type HunterStatus = "valid" | "invalid" | "accept_all" | "webmail" | "disposable" | "unknown";

export interface HunterUsage {
  plan: string | null;
  resetDate: string | null;
  /** remaining credits per bucket, as Hunter reports them (older plans: searches + verifications; newer: credits) */
  remaining: Record<string, number>;
}

export interface HunterPerson {
  email: string;
  first_name: string | null;
  last_name: string | null;
  position: string | null;
  department: string | null;
  seniority: string | null;
  linkedin: string | null;
  confidence: number | null;
  status: HunterStatus | null;
  source_url: string | null;
}

async function call<T>(apiKey: string, path: string, params: Record<string, string | number>): Promise<T | null> {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const res = await fetch(`${BASE}${path}?${qs}`, { headers: { "X-API-KEY": apiKey.trim(), Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (res.status === 401) throw new ConnectorError("Hunter rejected this API key. Check it and try again.", true);
  if (res.status === 429) throw new ConnectorError("Hunter limit reached (monthly credits used up or too many requests).");
  if (res.status === 202) return null; // verification still running on Hunter's side → treat as unknown
  if (res.status === 451) return null; // the person asked Hunter not to process their data → respect it
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new ConnectorError(`Hunter error (${res.status}). Try again shortly.`);
  const json = (await res.json().catch(() => ({}))) as { data?: T };
  return json.data ?? null;
}

/** Free call: checks the key and reads remaining credits. */
export async function hunterAccount(apiKey: string): Promise<HunterUsage & { email: string | null }> {
  if (apiKey.trim().length < 20) throw new ConnectorError("That doesn't look like a Hunter API key.");
  const d = await call<{
    email?: string;
    plan_name?: string;
    reset_date?: string;
    requests?: Record<string, { used?: number; available?: number }>;
  }>(apiKey, "/account", {});
  if (!d) throw new ConnectorError("Hunter didn't return account details. Try again.");
  const remaining: Record<string, number> = {};
  for (const [bucket, v] of Object.entries(d.requests ?? {})) {
    if (typeof v?.available === "number") remaining[bucket] = Math.max(0, v.available - (v.used ?? 0));
  }
  return { email: d.email ?? null, plan: d.plan_name ?? null, resetDate: d.reset_date ?? null, remaining };
}

export async function hunterVerifyKey(apiKey: string): Promise<AccountInfo> {
  const acc = await hunterAccount(apiKey);
  return {
    externalId: null,
    label: `${acc.plan ?? "Hunter"} plan · key ••••${apiKey.trim().slice(-4)}`,
    avatarUrl: null,
    metadata: { verified_at: new Date().toISOString(), remaining: acc.remaining, reset_date: acc.resetDate },
  };
}

/** Domain search (1 credit): people Hunter has found PUBLICLY on the web for this domain, with their source pages. */
export async function hunterDomainSearch(apiKey: string, domain: string): Promise<HunterPerson[]> {
  const d = await call<{
    emails?: {
      value: string;
      type?: string;
      confidence?: number;
      first_name?: string | null;
      last_name?: string | null;
      position?: string | null;
      department?: string | null;
      seniority?: string | null;
      linkedin?: string | null;
      verification?: { status?: string | null } | null;
      sources?: { uri?: string }[];
    }[];
  }>(apiKey, "/domain-search", { domain, type: "personal", limit: 10 });
  return (d?.emails ?? [])
    .filter((e) => e.value && (e.first_name || e.last_name))
    .map((e) => ({
      email: e.value.toLowerCase(),
      first_name: e.first_name ?? null,
      last_name: e.last_name ?? null,
      position: e.position ?? null,
      department: e.department ?? null,
      seniority: e.seniority ?? null,
      linkedin: e.linkedin ?? null,
      confidence: e.confidence ?? null,
      status: (e.verification?.status as HunterStatus) ?? null,
      source_url: e.sources?.[0]?.uri ?? null,
    }));
}

/** Email finder (1 credit if found): the address Hunter has evidence for, for one named person. */
export async function hunterFindEmail(apiKey: string, domain: string, firstName: string, lastName: string) {
  const d = await call<{ email?: string | null; score?: number; verification?: { status?: string | null } | null; sources?: { uri?: string }[] }>(
    apiKey,
    "/email-finder",
    { domain, first_name: firstName, last_name: lastName },
  );
  if (!d?.email) return null;
  return { email: d.email.toLowerCase(), score: d.score ?? null, status: (d.verification?.status as HunterStatus) ?? null, source_url: d.sources?.[0]?.uri ?? null };
}

/** Email verifier (verification credit): does this mailbox really exist? */
export async function hunterVerifyEmail(apiKey: string, email: string): Promise<HunterStatus> {
  const d = await call<{ status?: string }>(apiKey, "/email-verifier", { email });
  return (d?.status as HunterStatus) ?? "unknown";
}
