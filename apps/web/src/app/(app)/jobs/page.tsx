import type { Metadata } from "next";
import { adzunaConfigured, jsearchConfigured } from "@jobpilot/jobs";
import { createClient } from "@/lib/supabase/server";
import { JobsView, type MatchView } from "@/components/jobs/jobs-view";

export const metadata: Metadata = { title: "Jobs" };

const MATCH_SELECT = `job_id, score, verdict, reasons, gaps, status, matched_at,
  job:jobs ( id, source, title, company_name, company_logo, location, work_mode, employment_type,
             salary_min, salary_max, salary_currency, description, apply_url, publisher, posted_at )`;

export default async function JobsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: matches }, { data: lastSearch }, { data: profile }, { data: prefs }] = await Promise.all([
    supabase.from("job_matches").select(MATCH_SELECT).eq("user_id", user!.id).order("score", { ascending: false }).limit(300).returns<MatchView[]>(),
    supabase.from("job_searches").select("created_at, status, kept_count, scored_count").eq("user_id", user!.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("profiles").select("target_roles").eq("id", user!.id).single(),
    supabase.from("preferences").select("work_modes, locations").eq("user_id", user!.id).maybeSingle(),
  ]);

  return (
    <JobsView
      initialMatches={(matches ?? []).filter((m) => m.job)}
      lastSearchAt={lastSearch?.created_at ?? null}
      roles={profile?.target_roles ?? []}
      workModes={prefs?.work_modes ?? []}
      locations={prefs?.locations ?? []}
      extraSources={{ adzuna: adzunaConfigured(), jsearch: jsearchConfigured() }}
    />
  );
}
