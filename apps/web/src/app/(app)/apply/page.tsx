import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { ApplyManuallyView, type ManualJob } from "@/components/apply/apply-manually-view";

export const metadata: Metadata = { title: "Apply manually" };

/**
 * Matched jobs where outreach found NO confirmed email (we never guess one).
 * Email isn't the only way in: these are jobs to apply to directly, with the tailored resume ready.
 */
export default async function ApplyManuallyPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: runs } = await supabase.from("outreach_runs").select("job_id, summary, updated_at").eq("user_id", user!.id).eq("status", "done");
  const noEmail = (runs ?? []).filter((r) => !((r.summary as { confirmed?: number })?.confirmed ?? 0));
  const ids = noEmail.map((r) => r.job_id);

  const [{ data: matches }, { data: people }] = ids.length
    ? await Promise.all([
        supabase
          .from("job_matches")
          .select("job_id, score, verdict, status, applied_at, job:jobs(title, company_name, company_logo, location, work_mode, apply_url, publisher)")
          .eq("user_id", user!.id)
          .in("job_id", ids)
          .neq("status", "hidden"),
        supabase.from("decision_makers").select("job_id, name, title, linkedin_url").eq("user_id", user!.id).in("job_id", ids).not("linkedin_url", "is", null),
      ])
    : [{ data: [] }, { data: [] }];

  const jobs: ManualJob[] = (matches ?? [])
    .filter((m) => m.job)
    .map((m) => {
      const j = m.job as unknown as { title: string; company_name: string; company_logo: string | null; location: string | null; work_mode: string; apply_url: string; publisher: string | null };
      return {
        jobId: m.job_id,
        score: m.score,
        verdict: m.verdict,
        applied: m.status === "applied",
        appliedAt: m.applied_at,
        ...j,
        checkedAt: noEmail.find((r) => r.job_id === m.job_id)!.updated_at,
        linkedin: (people ?? []).filter((p) => p.job_id === m.job_id).map((p) => ({ name: p.name, title: p.title, url: p.linkedin_url! })),
      };
    })
    .sort((a, b) => b.score - a.score);

  return <ApplyManuallyView jobs={jobs} />;
}
