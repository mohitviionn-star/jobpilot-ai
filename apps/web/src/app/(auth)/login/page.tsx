import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";

export const metadata: Metadata = { title: "Log in" };

/** Turn Supabase's technical reason into advice a person can act on. */
function callbackMessage(reason?: string) {
  const r = (reason ?? "").toLowerCase();
  if (r.includes("code verifier") || r.includes("code_verifier") || r.includes("pkce"))
    return "Please open the sign-in link in the SAME browser where you asked for it (not the Gmail app or another browser), or log in with your password.";
  if (r.includes("expired") || r.includes("invalid")) return "That sign-in link has expired or was already used. Request a new one.";
  return "That sign-in link didn't work. Request a new one, or log in with your password.";
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; reason?: string }>;
}) {
  const { next, error, reason } = await searchParams;
  const message = error === "auth_callback" ? callbackMessage(reason) : error;
  return <AuthForm mode="login" next={next} initialError={message} />;
}
