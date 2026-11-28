import { ConnectorError, type AccountInfo, type OAuthCredentials } from "../types";

/**
 * LinkedIn: "Sign In with LinkedIn using OpenID Connect" + "Share on LinkedIn".
 * Docs: https://learn.microsoft.com/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2
 *       https://learn.microsoft.com/linkedin/marketing/community-management/shares/posts-api
 *
 * Note: reading your past posts (r_member_social) is partner-only, so the voice
 * profile in Phase 2 comes from the LinkedIn data export instead.
 */

const AUTH_URL = "https://www.linkedin.com/oauth/v2/authorization";
const TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
const USERINFO_URL = "https://api.linkedin.com/v2/userinfo";
const POSTS_URL = "https://api.linkedin.com/rest/posts";

export const LINKEDIN_SCOPES = ["openid", "profile", "email", "w_member_social"];

function clientConfig() {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new ConnectorError("LinkedIn is not configured (LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET missing)");
  return { clientId, clientSecret };
}

export function linkedinAuthUrl(opts: { redirectUri: string; state: string }) {
  const { clientId } = clientConfig();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: opts.redirectUri,
    state: opts.state,
    scope: LINKEDIN_SCOPES.join(" "),
  });
  return `${AUTH_URL}?${params}`;
}

export async function linkedinExchangeCode(opts: { code: string; redirectUri: string }): Promise<OAuthCredentials> {
  const { clientId, clientSecret } = clientConfig();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: opts.code,
      redirect_uri: opts.redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new ConnectorError(`LinkedIn token exchange failed: ${json.error_description ?? json.error ?? res.status}`);
  return {
    kind: "oauth",
    access_token: json.access_token,
    // Refresh tokens are only issued to approved partner apps; members simply reconnect (~every 60 days)
    refresh_token: json.refresh_token ?? null,
    expires_at: json.expires_in ? Date.now() + Number(json.expires_in) * 1000 : null,
    scope: json.scope ?? LINKEDIN_SCOPES.join(" "),
    token_type: "Bearer",
  };
}

export async function linkedinAccountInfo(accessToken: string): Promise<AccountInfo> {
  const res = await fetch(USERINFO_URL, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (res.status === 401) throw new ConnectorError("LinkedIn session expired. Please reconnect.", true);
  if (!res.ok) throw new ConnectorError(`Could not read LinkedIn profile (${res.status})`);
  const u = await res.json();
  return {
    externalId: u.sub ?? null,
    label: u.name ?? u.email ?? null,
    avatarUrl: u.picture ?? null,
    metadata: { email: u.email ?? null, locale: u.locale ?? null },
  };
}

/** Publish a text post as the member. Used in Phase 2 (Post Studio), always after an explicit click. */
export async function linkedinCreatePost(accessToken: string, memberId: string, text: string): Promise<{ postUrn: string | null }> {
  const res = await fetch(POSTS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "LinkedIn-Version": process.env.LINKEDIN_API_VERSION || "202610",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      author: `urn:li:person:${memberId}`,
      commentary: text,
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
  });
  if (res.status === 401) throw new ConnectorError("LinkedIn session expired. Please reconnect.", true);
  if (!res.ok) {
    const body = await res.text();
    throw new ConnectorError(`LinkedIn post failed (${res.status}): ${body.slice(0, 300)}`);
  }
  return { postUrn: res.headers.get("x-restli-id") };
}
