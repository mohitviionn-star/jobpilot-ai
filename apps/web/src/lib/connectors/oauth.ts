import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { siteUrl } from "@/lib/utils";

/**
 * OAuth helpers.
 *
 * state  = a random value we send to Google/LinkedIn and expect back unchanged.
 *          Stops attackers from tricking you into connecting THEIR account (CSRF).
 * PKCE   = a random "verifier" kept secret in a cookie; only its hash ("challenge")
 *          is sent out. Even if the returned ?code= leaks, it's useless without the verifier.
 */

export type OAuthProvider = "gmail" | "linkedin";

export const OAUTH_COOKIE = (provider: OAuthProvider) => `jp_oauth_${provider}`;

export function redirectUriFor(provider: OAuthProvider) {
  return siteUrl(`/api/connect/${provider}/callback`);
}

export function newOAuthState() {
  const state = randomBytes(24).toString("base64url");
  const codeVerifier = randomBytes(48).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { state, codeVerifier, codeChallenge };
}

export const oauthCookieOptions = {
  httpOnly: true, // JavaScript in the page can't read it
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const, // sent on the redirect back from Google/LinkedIn
  path: "/api/connect",
  maxAge: 60 * 10, // 10 minutes to finish connecting
};
