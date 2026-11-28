export type ProviderId = "gmail" | "linkedin" | "apollo" | "hunter";
export type ConnectionStatus = "connected" | "expired" | "error" | "revoked";

/** What we keep (encrypted) for OAuth providers */
export interface OAuthCredentials {
  kind: "oauth";
  access_token: string;
  refresh_token?: string | null;
  /** epoch ms */
  expires_at?: number | null;
  scope?: string | null;
  token_type?: string;
}

/** What we keep (encrypted) for API-key providers */
export interface ApiKeyCredentials {
  kind: "api_key";
  api_key: string;
}

export type Credentials = OAuthCredentials | ApiKeyCredentials;

/** Basic identity info returned after connecting, shown on the Connectors page */
export interface AccountInfo {
  externalId: string | null;
  label: string | null;
  avatarUrl: string | null;
  metadata?: Record<string, unknown>;
}

export class ConnectorError extends Error {
  constructor(
    message: string,
    /** true when the user must reconnect (token revoked/expired for good) */
    public readonly needsReconnect = false,
  ) {
    super(message);
  }
}
