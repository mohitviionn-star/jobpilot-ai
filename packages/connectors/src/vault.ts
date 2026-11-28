import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptJson, encryptJson } from "./crypto";
import { googleRefresh } from "./providers/google";
import { ConnectorError, type AccountInfo, type ConnectionStatus, type Credentials, type OAuthCredentials, type ProviderId } from "./types";

/**
 * The vault: the ONLY code that reads/writes encrypted credentials.
 * It must be given an ADMIN Supabase client (secret key), because regular users
 * can't read the encrypted column (see the column grants in the migration).
 */

type Admin = SupabaseClient;

export async function saveConnection(
  admin: Admin,
  userId: string,
  provider: ProviderId,
  credentials: Credentials,
  account: AccountInfo,
  scopes: string[] = [],
) {
  const { error } = await admin.from("connections").upsert(
    {
      user_id: userId,
      provider,
      status: "connected",
      scopes,
      encrypted_credentials: encryptJson(credentials),
      external_account_id: account.externalId,
      account_label: account.label,
      account_avatar_url: account.avatarUrl,
      expires_at: credentials.kind === "oauth" && credentials.expires_at ? new Date(credentials.expires_at).toISOString() : null,
      last_health_check_at: new Date().toISOString(),
      last_error: null,
      metadata: account.metadata ?? {},
    },
    { onConflict: "user_id,provider" },
  );
  if (error) throw new Error(`Could not save connection: ${error.message}`);
}

export async function markConnection(admin: Admin, userId: string, provider: ProviderId, status: ConnectionStatus, lastError: string | null) {
  await admin
    .from("connections")
    .update({ status, last_error: lastError, last_health_check_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("provider", provider);
}

export async function deleteConnection(admin: Admin, userId: string, provider: ProviderId) {
  await admin.from("connections").delete().eq("user_id", userId).eq("provider", provider);
}

export async function loadCredentials<T extends Credentials = Credentials>(
  admin: Admin,
  userId: string,
  provider: ProviderId,
): Promise<{ credentials: T; externalAccountId: string | null; status: ConnectionStatus } | null> {
  const { data, error } = await admin
    .from("connections")
    .select("encrypted_credentials, external_account_id, status")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return { credentials: decryptJson<T>(data.encrypted_credentials), externalAccountId: data.external_account_id, status: data.status as ConnectionStatus };
}

/**
 * Returns a usable access token for an OAuth provider, refreshing it first if it
 * expires within 2 minutes. Marks the connection "expired" if the user must reconnect.
 */
export async function getAccessToken(admin: Admin, userId: string, provider: "gmail" | "linkedin") {
  const loaded = await loadCredentials<OAuthCredentials>(admin, userId, provider);
  if (!loaded) throw new ConnectorError(`${provider === "gmail" ? "Gmail" : "LinkedIn"} is not connected.`, true);

  let creds = loaded.credentials;
  const expiresSoon = creds.expires_at != null && creds.expires_at < Date.now() + 2 * 60 * 1000;

  if (expiresSoon) {
    if (provider !== "gmail") {
      await markConnection(admin, userId, provider, "expired", "Access expired. Please reconnect.");
      throw new ConnectorError("LinkedIn access expired. Please reconnect.", true);
    }
    try {
      creds = await googleRefresh(creds);
      await admin
        .from("connections")
        .update({
          encrypted_credentials: encryptJson(creds),
          expires_at: creds.expires_at ? new Date(creds.expires_at).toISOString() : null,
          status: "connected",
          last_error: null,
        })
        .eq("user_id", userId)
        .eq("provider", provider);
    } catch (err) {
      const e = err instanceof ConnectorError ? err : new ConnectorError(String(err));
      await markConnection(admin, userId, provider, e.needsReconnect ? "expired" : "error", e.message);
      throw e;
    }
  }

  return { accessToken: creds.access_token, externalAccountId: loaded.externalAccountId };
}
