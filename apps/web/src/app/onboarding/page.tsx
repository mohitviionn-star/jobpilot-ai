import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import type { PreferencesRow, ProfileRow, ResumeRow } from "@/lib/types";

export const metadata: Metadata = { title: "Set up your autopilot" };

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: preferences }, { data: resume }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single<ProfileRow>(),
    supabase.from("preferences").select("*").eq("user_id", user.id).maybeSingle<PreferencesRow>(),
    supabase.from("resumes").select("*").eq("user_id", user.id).eq("is_master", true).maybeSingle<ResumeRow>(),
  ]);

  if (!profile) redirect("/login");
  if (profile.onboarding_done) redirect("/dashboard");

  return <OnboardingWizard profile={profile} preferences={preferences} masterResume={resume} />;
}
