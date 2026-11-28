import { NextResponse, type NextRequest } from "next/server";
import {
  ConnectorError,
  GMAIL_SCOPES,
  LINKEDIN_SCOPES,
  googleAccountInfo,
  googleExchangeCode,
  linkedinAccountInfo,
  linkedinExchangeCode,
  saveConnection,
} from "@jobpilot/connectors";
import { getUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { OAUTH_COOKIE, oauthCookieOptions, redirectUriFor } from "@/lib/connectors/oauth";
import { siteUrl } from "@/lib/utils";

/**
 * GET /api/connect/{provider}/callback?code=...&state=...
 * Step 2 of OAuth: Google/LinkedIn send the user back here. We check the state,
 * swap the one-time code for tokens, read basic account info, and store
 * everything ENCRYPTED in the vault.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (provider !== "gmail" && provider !== "linkedin") return NextResponse.redirect(siteUrl("/connectors"));

  const back = (query: string) => {
    const res = NextResponse.redirect(siteUrl(`/connectors?${query}`));
    res.cookies.set(OAUTH_COOKIE(provider), "", { ...oauthCookieOptions, maxAge: 0 }); // one-time use
    return res;
  };

  const { searchParams } = req.nextUrl;
  const providerError = searchParams.get("error");
  if (providerError) {
    // e.g. user clicked "Cancel" on the consent screen
    return back(`error=${encodeURIComponent(searchParams.get("error_description") ?? "Connection was cancelled")}`);
  }

  const user = await getUser();
  if (!user) return NextResponse.redirect(siteUrl("/login?next=/connectors"));

  let saved: { state: string; codeVerifier: string; uid: string } | null = null;
  try {
    saved = JSON.parse(req.cookies.get(OAUTH_COOKIE(provider))?.value ?? "null");
  } catch {
    saved = null;
  }
  const code = searchParams.get("code");
  if (!saved || !code || saved.state !== searchParams.get("state") || saved.uid !== user.id) {
    return back("error=" + encodeURIComponent("Security check failed (state mismatch). Please try connecting again."));
  }

  try {
    const redirectUri = redirectUriFor(provider);
    const admin = createAdminClient();

    if (provider === "gmail") {
      const credentials = await googleExchangeCode({ code, redirectUri, codeVerifier: saved.codeVerifier });
      const account = await googleAccountInfo(credentials.access_token);
      await saveConnection(admin, user.id, "gmail", credentials, account, credentials.scope?.split(" ") ?? GMAIL_SCOPES);
    } else {
      const credentials = await linkedinExchangeCode({ code, redirectUri });
      const account = await linkedinAccountInfo(credentials.access_token);
      await saveConnection(admin, user.id, "linkedin", credentials, account, credentials.scope?.split(/[ ,]/) ?? LINKEDIN_SCOPES);
    }
    return back(`connected=${provider}`);
  } catch (err) {
    console.error(`[connect:${provider}]`, err);
    const message = err instanceof ConnectorError ? err.message : "Something went wrong while connecting. Please try again.";
    return back(`error=${encodeURIComponent(message)}`);
  }
}
