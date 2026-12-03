import { ConnectorError, type AccountInfo } from "../types";

/**
 * Apollo.io: the user brings their own API key (Apollo → Settings → Integrations → API).
 * We send it in the `x-api-key` header. People search/enrichment use the user's own credits (Phase 5).
 * Docs: https://docs.apollo.io/reference/authentication
 */

const BASE = "https://api.apollo.io/api/v1";

function headers(apiKey: string) {
  return { "Content-Type": "application/json", "Cache-Control": "no-cache", "x-api-key": apiKey };
}

/** Checks the key is valid. Cheap call: uses no credits. */
export async function apolloVerifyKey(apiKey: string): Promise<AccountInfo> {
  const key = apiKey.trim();
  if (key.length < 10) throw new ConnectorError("That doesn't look like an Apollo API key.");

  let res = await fetch(`${BASE}/auth/health`, { headers: headers(key), signal: AbortSignal.timeout(30_000) });
  // A scoped key (only People Search + Bulk Enrichment ticked) may not be allowed to call /auth/health.
  // Check it with the endpoint JobPilot actually uses instead: a 1-result people search (free, 0 credits).
  if (res.status === 403) {
    const q = new URLSearchParams({ "q_organization_domains_list[]": "apollo.io", page: "1", per_page: "1" });
    res = await fetch(`${BASE}/mixed_people/api_search?${q}`, { method: "POST", headers: headers(key), signal: AbortSignal.timeout(30_000) });
    if (res.status === 403) throw new ConnectorError("This Apollo key can't use People Search. Create a key with People Search + Bulk People Enrichment ticked.", true);
  }
  if (res.status === 401) throw new ConnectorError("Apollo rejected this API key. Check it and try again.", true);
  if (res.status === 429) throw new ConnectorError("Apollo rate limit hit. Wait a minute and try again.");
  if (!res.ok) throw new ConnectorError(`Apollo error (${res.status}). Try again shortly.`);

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (json.is_logged_in === false) throw new ConnectorError("Apollo rejected this API key. Check it and try again.", true);

  return {
    externalId: null,
    label: `API key ••••${key.slice(-4)}`,
    avatarUrl: null,
    metadata: { verified_at: new Date().toISOString() },
  };
}

async function post<T>(apiKey: string, path: string, query: URLSearchParams, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}?${query}`, {
    method: "POST",
    headers: headers(apiKey.trim()),
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 401) throw new ConnectorError("Apollo rejected this API key. Check it and try again.", true);
  if (res.status === 403)
    throw new ConnectorError("This Apollo API key can't use people search / enrichment. In Apollo → Settings → API keys, enable those endpoints (or use a master key).", true);
  if (res.status === 429) throw new ConnectorError("Apollo limit reached (too many requests, or credits used up).");
  if (res.status === 402 || res.status === 422) {
    const text = await res.text().catch(() => "");
    throw new ConnectorError(/credit/i.test(text) ? "Apollo credits used up." : `Apollo refused the request (${res.status}).`);
  }
  if (!res.ok) throw new ConnectorError(`Apollo error (${res.status}). Try again shortly.`);
  return (await res.json().catch(() => ({}))) as T;
}

export interface ApolloPerson {
  id: string;
  first_name: string;
  /** Search hides most of the surname (e.g. "S***"); the full one comes back with the email */
  last_name: string | null;
  title: string | null;
  has_email: boolean;
}

/**
 * People search (FREE, 0 credits): people Apollo knows at this company domain with hiring-relevant titles.
 * Returns no emails, only ids to reveal later.
 */
export async function apolloPeopleSearch(
  apiKey: string,
  domain: string,
  filter: { titles?: string[]; seniorities?: string[] },
  perPage = 25,
): Promise<ApolloPerson[]> {
  const q = new URLSearchParams();
  q.append("q_organization_domains_list[]", domain);
  for (const t of filter.titles ?? []) q.append("person_titles[]", t);
  for (const s of filter.seniorities ?? []) q.append("person_seniorities[]", s);
  if (filter.titles?.length) q.set("include_similar_titles", "true");
  q.set("page", "1");
  q.set("per_page", String(perPage));
  const d = await post<{ people?: { id?: string; first_name?: string; last_name?: string; last_name_obfuscated?: string; title?: string; has_email?: boolean }[] }>(
    apiKey,
    "/mixed_people/api_search",
    q,
  );
  return (d.people ?? [])
    .filter((p) => p.id && p.first_name)
    .map((p) => ({ id: p.id!, first_name: p.first_name!, last_name: p.last_name || p.last_name_obfuscated || null, title: p.title ?? null, has_email: p.has_email !== false }));
}

export interface ApolloReveal {
  id: string;
  name: string | null;
  title: string | null;
  linkedin_url: string | null;
  email: string | null;
  /** "verified" is the only status JobPilot trusts for a draft */
  email_status: string | null;
}

/** Bulk enrichment (1 credit per person Apollo has data for, max 10 per call): the WORK email + its status. */
export async function apolloRevealEmails(apiKey: string, ids: string[]): Promise<ApolloReveal[]> {
  if (!ids.length) return [];
  const q = new URLSearchParams({ reveal_personal_emails: "false", reveal_phone_number: "false" });
  const d = await post<{ matches?: ({ id?: string; name?: string; title?: string; linkedin_url?: string; email?: string | null; email_status?: string | null } | null)[] }>(
    apiKey,
    "/people/bulk_match",
    q,
    { details: ids.slice(0, 10).map((id) => ({ id })) },
  );
  return (d.matches ?? [])
    .filter((m): m is NonNullable<typeof m> => !!m?.id)
    .map((m) => ({
      id: m.id!,
      name: m.name ?? null,
      title: m.title ?? null,
      linkedin_url: m.linkedin_url ?? null,
      email: m.email && !/email_not_unlocked|domain\.com$/i.test(m.email) ? m.email.toLowerCase() : null,
      email_status: m.email_status ?? null,
    }));
}
