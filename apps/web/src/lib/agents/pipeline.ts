import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTOPILOT_DEFAULTS, PIPELINE_STEPS, type CompanyBrief, type PipelineStep, type ResearchDepth, type Resume, type StepState } from "@jobpilot/shared";
import { adaptBriefToRole, findReusableBrief, researchCompany } from "./research";
import { tailorResume } from "./tailor";
import { renderResumePdf } from "@/lib/pdf/resume-pdf";
import { withUserAi } from "@/lib/ai/anthropic";

/**
 * Runs the agent crew for ONE job: research -> tailor -> pdf.
 * - Each step's status is saved, so the page can show live progress.
 * - Steps whose output already exists are skipped, so a failed run can be retried cheaply.
 * - Uses the ADMIN client (server-only); every query is filtered by userId.
 */

type Steps = Partial<Record<PipelineStep, StepState>>;

export async function runPipeline(admin: SupabaseClient, userId: string, jobId: string, opts: { force?: boolean } = {}) {
  return withUserAi(admin, userId, () => pipelineWork(admin, userId, jobId, opts));
}

async function pipelineWork(admin: SupabaseClient, userId: string, jobId: string, opts: { force?: boolean }) {
  const now = () => new Date().toISOString();
  let steps: Steps = Object.fromEntries(PIPELINE_STEPS.map((s) => [s, { status: "pending" }]));

  const save = async (patch: Record<string, unknown>) => {
    await admin.from("job_pipelines").update(patch).eq("user_id", userId).eq("job_id", jobId);
  };
  const setStep = async (step: PipelineStep, state: StepState) => {
    steps = { ...steps, [step]: state };
    await save({ steps, current_step: step, status: "running" });
  };

  try {
    await save({ status: "running", steps, error: null });

    // ---- load everything the agents need ----
    const [{ data: job }, { data: resumeRow }] = await Promise.all([
      admin.from("jobs").select("id, title, company_name, company_domain, location, description, apply_url").eq("id", jobId).single(),
      admin.from("resumes").select("id, parsed_json").eq("user_id", userId).eq("is_master", true).maybeSingle(),
    ]);
    if (!job) throw new Error("Job not found");
    const master = resumeRow?.parsed_json as Resume | null;
    if (!master) throw new Error("Upload and parse your resume first (Profile → Resume).");

    if (opts.force) {
      await Promise.all([
        admin.from("company_research").delete().eq("user_id", userId).eq("job_id", jobId),
        admin.from("resume_variants").delete().eq("user_id", userId).eq("job_id", jobId),
      ]);
    }

    // ---- 1. research (depth = the user's setting: full / light / off) ----
    let brief: CompanyBrief | null = null;
    const [{ data: existingResearch }, { data: apSettings }] = await Promise.all([
      admin.from("company_research").select("brief").eq("user_id", userId).eq("job_id", jobId).maybeSingle(),
      admin.from("autopilot_settings").select("research_depth").eq("user_id", userId).maybeSingle(),
    ]);
    const depth = ((apSettings?.research_depth as ResearchDepth | undefined) ?? AUTOPILOT_DEFAULTS.research_depth) as ResearchDepth;
    if (existingResearch) {
      brief = existingResearch.brief as CompanyBrief;
      await setStep("research", { status: "done", finished_at: now() });
    } else if (depth === "off") {
      // resume + emails work from the job post alone; the people finder still looks up the company website
      await setStep("research", { status: "skipped", finished_at: now() });
    } else {
      await setStep("research", { status: "running", started_at: now() });
      try {
        const reusable = await findReusableBrief(admin, userId, job, depth);
        let row: { depth: "full" | "light"; reused_from: string | null };
        if (reusable) {
          // same company researched recently: keep its facts, rewrite only the parts about THIS role
          brief = await adaptBriefToRole(reusable.brief, job, master);
          row = { depth: reusable.depth, reused_from: reusable.created_at };
        } else {
          brief = (await researchCompany(job, master, depth)).brief;
          row = { depth, reused_from: null };
        }
        await admin.from("company_research").upsert(
          { user_id: userId, job_id: jobId, company_name: job.company_name, brief, sources: brief.sources, ...row },
          { onConflict: "user_id,job_id" },
        );
        await setStep("research", { status: "done", started_at: steps.research?.started_at, finished_at: now() });
      } catch (err) {
        // research is a nice-to-have: carry on like research "Off" (resume + emails from the job post)
        // instead of losing the whole job. "Run again" on the job page retries it.
        console.error("[pipeline] research failed, continuing without it", jobId, err);
        brief = null;
        const reason = err instanceof Error ? err.message.slice(0, 160) : "unknown error";
        await setStep("research", { status: "skipped", error: reason, started_at: steps.research?.started_at, finished_at: now() });
      }
    }

    // ---- 2. tailor ----
    const { data: existingVariant } = await admin.from("resume_variants").select("variant_json, pdf_path").eq("user_id", userId).eq("job_id", jobId).maybeSingle();
    let variant = existingVariant?.variant_json as Resume | undefined;
    if (variant) {
      await setStep("tailor", { status: "done", finished_at: now() });
    } else {
      await setStep("tailor", { status: "running", started_at: now() });
      const t = await tailorResume(master, job, brief);
      variant = t.variant;
      await admin.from("resume_variants").upsert(
        {
          user_id: userId,
          job_id: jobId,
          master_resume_id: resumeRow!.id,
          variant_json: t.variant,
          change_log: t.changeLog,
          keywords: t.keywords,
          ats_before: t.atsBefore,
          ats_after: t.atsAfter,
          pdf_path: null,
        },
        { onConflict: "user_id,job_id" },
      );
      await setStep("tailor", { status: "done", started_at: steps.tailor?.started_at, finished_at: now() });
    }

    // ---- 3. pdf ----
    if (existingVariant?.pdf_path && !opts.force) {
      await setStep("pdf", { status: "done", finished_at: now() });
    } else {
      await setStep("pdf", { status: "running", started_at: now() });
      const pdf = await renderResumePdf(variant!);
      const path = `${userId}/${jobId}.pdf`;
      const { error: upErr } = await admin.storage.from("tailored-resumes").upload(path, pdf, { contentType: "application/pdf", upsert: true });
      if (upErr) throw new Error(`PDF upload failed: ${upErr.message}`);
      await admin.from("resume_variants").update({ pdf_path: path }).eq("user_id", userId).eq("job_id", jobId);
      await setStep("pdf", { status: "done", started_at: steps.pdf?.started_at, finished_at: now() });
    }

    await save({ status: "done", current_step: null, steps });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Pipeline failed";
    console.error("[pipeline]", jobId, err);
    const running = PIPELINE_STEPS.find((s) => steps[s]?.status === "running");
    if (running) steps = { ...steps, [running]: { ...steps[running], status: "failed", error: message, finished_at: now() } };
    await save({ status: "failed", error: message, steps });
  }
}
