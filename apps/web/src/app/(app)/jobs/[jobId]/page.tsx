import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CompanyBrief, Resume } from "@jobpilot/shared";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceView } from "@/components/workspace/workspace-view";
import type { PipelineView } from "@/lib/actions/pipeline";

export const metadata: Metadata = { title: "Job workspace" };

/** Everything JobPilot's agents produced for ONE job, in one place. */
export default async function JobWorkspacePage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: match }, { data: pipeline }, { data: research }, { data: variant }, { data: master }] = await Promise.all([
    supabase
      .from("job_matches")
      .select("score, verdict, reasons, gaps, status, applied_at, ai_scored, job:jobs(id, title, company_name, company_logo, location, work_mode, apply_url, publisher, description)")
      .eq("user_id", user!.id)
      .eq("job_id", jobId)
      .maybeSingle(),
    supabase.from("job_pipelines").select("status, steps, current_step, error, updated_at").eq("user_id", user!.id).eq("job_id", jobId).maybeSingle<PipelineView>(),
    supabase.from("company_research").select("brief, depth, reused_from").eq("user_id", user!.id).eq("job_id", jobId).maybeSingle(),
    supabase.from("resume_variants").select("variant_json, change_log, keywords, ats_before, ats_after, pdf_path, updated_at").eq("user_id", user!.id).eq("job_id", jobId).maybeSingle(),
    supabase.from("resumes").select("parsed_json").eq("user_id", user!.id).eq("is_master", true).maybeSingle(),
  ]);

  if (!match?.job) notFound();
  const job = match.job as unknown as {
    id: string;
    title: string;
    company_name: string;
    company_logo: string | null;
    location: string | null;
    work_mode: string;
    apply_url: string;
    publisher: string | null;
  };

  return (
    <WorkspaceView
      jobId={jobId}
      job={job}
      match={{ score: match.score, verdict: match.verdict, reasons: match.reasons as string[], gaps: match.gaps as string[], status: match.status, applied_at: match.applied_at, ai_scored: match.ai_scored }}
      pipeline={pipeline}
      brief={(research?.brief as CompanyBrief) ?? null}
      briefMeta={research ? { depth: research.depth as "full" | "light", reusedFrom: research.reused_from as string | null } : null}
      variant={
        variant
          ? {
              resume: variant.variant_json as Resume,
              changeLog: variant.change_log as string[],
              keywords: variant.keywords as { keyword: string; before: boolean; after: boolean }[],
              atsBefore: variant.ats_before ?? 0,
              atsAfter: variant.ats_after ?? 0,
              hasPdf: !!variant.pdf_path,
              updatedAt: variant.updated_at,
            }
          : null
      }
      master={(master?.parsed_json as Resume) ?? null}
    />
  );
}
