import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { publicOrigin } from "@/lib/public-origin";

/**
 * Where email links and Google sign-in come back to.
 * Supabase sends either ?code=... (PKCE flow) or ?token_hash=...&type=...
 * We exchange it for a login session cookie, then redirect onward.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = publicOrigin(request); // NOT request.nextUrl.origin: that's the container's 0.0.0.0:3000 in production
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const nextParam = searchParams.get("next") ?? "/dashboard";
  // Only allow same-site paths ("/x"), never "//evil.com" or "https://...": blocks open redirects
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";

  const supabase = await createClient();

  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
      : { error: new Error("Missing code") };

  if (error) {
    console.error("[auth/callback]", error.message);
    // Supabase can also send its own error (e.g. expired link) in the query string
    const reason = searchParams.get("error_description") ?? error.message;
    return NextResponse.redirect(`${origin}/login?error=auth_callback&reason=${encodeURIComponent(reason.slice(0, 200))}`);
  }
  return NextResponse.redirect(`${origin}${next}`);
}
