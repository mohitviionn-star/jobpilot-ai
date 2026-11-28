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

  const res = await fetch(`${BASE}/auth/health`, { headers: headers(key) });
  if (res.status === 401 || res.status === 403) throw new ConnectorError("Apollo rejected this API key. Check it and try again.", true);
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
