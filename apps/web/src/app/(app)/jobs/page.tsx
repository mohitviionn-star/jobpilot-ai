import type { Metadata } from "next";
import { adzunaConfigured, jsearchConfigured } from "@jobpilot/jobs";
import { createClient } from "@/lib/supabase/server";
import { getQuotaSnapshot } from "@/lib/jobs/quota";
import { buildSearchPlan, guessCountry } from "@/lib/jobs/search-plan";
import { JobsView, type MatchView } from "@/components/jobs/jobs-view";
import { listLinkedInSearches } from "@/lib/actions/linkedin-searches";

export const metadata: Metadata = { title: "Jobs" };

const MATCH_SELECT = `job_id, score, verdict, reasons, gaps, status, matched_at, found_at, applied_at, ai_scored, keyword_score,
  job:jobs ( id, source, title, company_name, company_logo, location, country, work_mode, employment_type,
             salary_min, salary_max, salary_currency, description, apply_url, publisher, posted_at )`;

export default async function JobsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: matches }, { data: lastSearch }, { data: profile }, { data: prefs }, { data: sourceRows }, quota, { count: searchIndex }, { data: pipelines }] = await Promise.all([
    supabase
      .from("job_matches")
      .select(MATCH_SELECT)
      .eq("user_id", user!.id)
      .order("ai_scored", { ascending: false })
      .order("score", { ascending: false })
      .order("keyword_score", { ascending: false })
      .limit(600)
      .returns<MatchView[]>(),
    supabase.from("job_searches").select("created_at").eq("user_id", user!.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("profiles").select("target_roles, location").eq("id", user!.id).single(),
    supabase.from("preferences").select("work_modes, locations, currency").eq("user_id", user!.id).maybeSingle(),
    supabase.from("job_source_settings").select("source, enabled").eq("user_id", user!.id),
    getQuotaSnapshot(supabase, user!.id),
    supabase.from("job_searches").select("id", { count: "exact", head: true }).eq("user_id", user!.id),
    supabase.from("job_pipelines").select("job_id").eq("user_id", user!.id),
  ]);
  const linkedinSearches = await listLinkedInSearches();
  const withAgents = new Set((pipelines ?? []).map((p) => p.job_id));

  // Same plan the search will use, so we can show its cost up front
  const enabled = (s: string) => sourceRows?.find((r) => r.source === s)?.enabled ?? true;
  const roles = profile?.target_roles ?? [];
  const plan = buildSearchPlan({
    roles,
    workModes: prefs?.work_modes?.length ? prefs.work_modes : ["remote", "hybrid", "onsite"],
    locations: prefs?.locations ?? [],
    country: guessCountry(prefs?.currency ?? null, profile?.location ?? null),
    searchIndex: searchIndex ?? 0,
    enabled,
    adzunaReady: adzunaConfigured(),
    jsearchReady: jsearchConfigured() && !quota.jsearch.exhausted,
  });

  return (
    <JobsView
      initialMatches={(matches ?? []).filter((m) => m.job).map((m) => ({ ...m, agents: withAgents.has(m.job_id) }))}
      lastSearchAt={lastSearch?.created_at ?? null}
      roles={roles}
      workModes={prefs?.work_modes ?? []}
      locations={prefs?.locations ?? []}
      extraSources={{ adzuna: adzunaConfigured(), jsearch: jsearchConfigured() }}
      quota={quota}
      searchCost={{
        remotive: plan.remotive.length + plan.himalayas.length + plan.jobicy.length + plan.remoteok.length,
        adzuna: plan.adzuna.length,
        jsearch: plan.jsearch.length,
      }}
      nextRoles={plan.roles}
      linkedinSearches={linkedinSearches}
    />
  );
}
