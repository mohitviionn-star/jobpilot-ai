import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { ProfileView } from "@/components/profile/profile-view";
import type { PreferencesRow, ProfileRow, ResumeRow } from "@/lib/types";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: profile }, { data: preferences }, { data: resume }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user!.id).single<ProfileRow>(),
    supabase.from("preferences").select("*").eq("user_id", user!.id).maybeSingle<PreferencesRow>(),
    supabase.from("resumes").select("*").eq("user_id", user!.id).eq("is_master", true).maybeSingle<ResumeRow>(),
  ]);

  return <ProfileView profile={profile!} preferences={preferences} resume={resume} initialTab={tab} />;
}
