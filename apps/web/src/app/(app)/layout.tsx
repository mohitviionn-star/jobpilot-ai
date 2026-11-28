import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/app/app-shell";
import type { ProfileRow } from "@/lib/types";

/**
 * Layout for every logged-in page (dashboard, profile, ...).
 * Server-side guard: not logged in -> /login, onboarding not finished -> /onboarding.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single<ProfileRow>();
  if (!profile?.onboarding_done) redirect("/onboarding");

  return (
    <AppShell user={{ name: profile.full_name ?? user.email ?? "Pilot", email: user.email ?? "", avatarUrl: profile.avatar_url }}>
      {children}
    </AppShell>
  );
}
