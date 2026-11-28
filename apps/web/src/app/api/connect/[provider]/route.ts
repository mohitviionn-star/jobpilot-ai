import { NextResponse, type NextRequest } from "next/server";
import { googleAuthUrl, linkedinAuthUrl } from "@jobpilot/connectors";
import { getUser } from "@/lib/supabase/server";
import { newOAuthState, OAUTH_COOKIE, oauthCookieOptions, redirectUriFor, type OAuthProvider } from "@/lib/connectors/oauth";
import { siteUrl } from "@/lib/utils";

/**
 * GET /api/connect/gmail | /api/connect/linkedin
 * Step 1 of OAuth: remember a random state (+ PKCE verifier) in a cookie, then
 * send the user to Google/LinkedIn's consent screen.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (provider !== "gmail" && provider !== "linkedin") {
    return NextResponse.redirect(siteUrl("/connectors?error=unknown_provider"));
  }

  const user = await getUser();
  if (!user) return NextResponse.redirect(siteUrl("/login?next=/connectors"));

  const { state, codeVerifier, codeChallenge } = newOAuthState();
  const redirectUri = redirectUriFor(provider as OAuthProvider);

  let url: string;
  try {
    url =
      provider === "gmail"
        ? googleAuthUrl({ redirectUri, state, codeChallenge, loginHint: user.email })
        : linkedinAuthUrl({ redirectUri, state });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Connector not configured";
    return NextResponse.redirect(siteUrl(`/connectors?error=${encodeURIComponent(message)}`));
  }

  const res = NextResponse.redirect(url);
  res.cookies.set(OAUTH_COOKIE(provider), JSON.stringify({ state, codeVerifier, uid: user.id }), oauthCookieOptions);
  return res;
}
