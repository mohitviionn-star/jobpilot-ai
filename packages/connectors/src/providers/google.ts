import { ConnectorError, type AccountInfo, type OAuthCredentials } from "../types";
import { buildMimeMessage, type MimeAttachment } from "../mime";

/**
 * Google OAuth 2.0 + Gmail API.
 * Docs: https://developers.google.com/identity/protocols/oauth2/web-server
 *       https://developers.google.com/gmail/api/reference/rest/v1/users.drafts/create
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

/** gmail.compose = create/update drafts (and send). We only ever create drafts. */
export const GMAIL_SCOPES = ["openid", "email", "profile", "https://www.googleapis.com/auth/gmail.compose"];

function clientConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new ConnectorError("Google is not configured (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET missing)");
  return { clientId, clientSecret };
}

export function googleAuthUrl(opts: { redirectUri: string; state: string; codeChallenge: string; loginHint?: string }) {
  const { clientId } = clientConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: GMAIL_SCOPES.join(" "),
    state: opts.state,
    code_challenge: opts.codeChallenge,
    code_challenge_method: "S256",
    access_type: "offline", // ask for a refresh token so we can work while the user is away
    prompt: "consent", // always show consent so Google re-issues a refresh token
    include_granted_scopes: "true",
  });
  if (opts.loginHint) params.set("login_hint", opts.loginHint);
  return `${AUTH_URL}?${params}`;
}

function toCredentials(json: Record<string, unknown>, previous?: OAuthCredentials): OAuthCredentials {
  return {
    kind: "oauth",
    access_token: String(json.access_token),
    // Google only returns refresh_token on first consent; keep the old one on refresh
    refresh_token: (json.refresh_token as string | undefined) ?? previous?.refresh_token ?? null,
    expires_at: json.expires_in ? Date.now() + Number(json.expires_in) * 1000 : null,
    scope: (json.scope as string | undefined) ?? previous?.scope ?? null,
    token_type: (json.token_type as string | undefined) ?? "Bearer",
  };
}

export async function googleExchangeCode(opts: { code: string; redirectUri: string; codeVerifier: string }) {
  const { clientId, clientSecret } = clientConfig();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: opts.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: opts.redirectUri,
      grant_type: "authorization_code",
      code_verifier: opts.codeVerifier,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new ConnectorError(`Google token exchange failed: ${json.error_description ?? json.error ?? res.status}`);
  const credentials = toCredentials(json);
  const granted = (credentials.scope ?? "").split(" ");
  if (!granted.includes("https://www.googleapis.com/auth/gmail.compose")) {
    throw new ConnectorError("Gmail permission was not granted. Please reconnect and tick the Gmail checkbox on Google's consent screen.");
  }
  return credentials;
}

export async function googleRefresh(previous: OAuthCredentials): Promise<OAuthCredentials> {
  if (!previous.refresh_token) throw new ConnectorError("Google session expired. Please reconnect Gmail.", true);
  const { clientId, clientSecret } = clientConfig();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: previous.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  const json = await res.json();
  if (!res.ok) {
    // invalid_grant = refresh token revoked/expired (e.g. user removed access, or 7-day limit in Testing mode)
    throw new ConnectorError(`Google session expired (${json.error ?? res.status}). Please reconnect Gmail.`, json.error === "invalid_grant");
  }
  return toCredentials(json, previous);
}

export async function googleAccountInfo(accessToken: string): Promise<AccountInfo> {
  const res = await fetch(USERINFO_URL, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new ConnectorError(`Could not read Google profile (${res.status})`, res.status === 401);
  const u = await res.json();
  return { externalId: u.sub ?? null, label: u.email ?? u.name ?? null, avatarUrl: u.picture ?? null, metadata: { name: u.name ?? null } };
}

export async function googleRevoke(credentials: OAuthCredentials) {
  const token = credentials.refresh_token ?? credentials.access_token;
  await fetch(`${REVOKE_URL}?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => undefined);
}

/** Gmail: basic mailbox info. Used as a health check. */
export async function gmailProfile(accessToken: string): Promise<{ emailAddress: string; messagesTotal: number }> {
  const res = await fetch(`${GMAIL_API}/profile`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (res.status === 401) throw new ConnectorError("Gmail access was revoked. Please reconnect.", true);
  if (!res.ok) throw new ConnectorError(`Gmail API error (${res.status})`);
  return res.json();
}

/** Gmail: save a DRAFT (never sends). Returns the draft id and a link to open it. */
export async function gmailCreateDraft(
  accessToken: string,
  draft: { from?: string; to: string; subject: string; html: string; text?: string; attachments?: MimeAttachment[] },
): Promise<{ draftId: string; messageId: string; threadId: string; url: string }> {
  const raw = buildMimeMessage(draft);
  const res = await fetch(`${GMAIL_API}/drafts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { raw } }),
  });
  if (res.status === 401) throw new ConnectorError("Gmail access was revoked. Please reconnect.", true);
  const json = await res.json();
  if (!res.ok) throw new ConnectorError(`Could not create Gmail draft: ${json.error?.message ?? res.status}`);
  return {
    draftId: json.id,
    messageId: json.message?.id,
    threadId: json.message?.threadId,
    url: `https://mail.google.com/mail/u/0/#drafts?compose=${json.message?.id}`,
  };
}
