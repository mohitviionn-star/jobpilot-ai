import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { DashboardView } from "@/components/app/dashboard-view";
import type { PreferencesRow, ProfileRow, ResumeRow } from "@/lib/types";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: profile }, { data: preferences }, { data: resume }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user!.id).single<ProfileRow>(),
    supabase.from("preferences").select("*").eq("user_id", user!.id).maybeSingle<PreferencesRow>(),
    supabase.from("resumes").select("*").eq("user_id", user!.id).eq("is_master", true).maybeSingle<ResumeRow>(),
  ]);

  return <DashboardView profile={profile!} preferences={preferences} resume={resume} />;
}
