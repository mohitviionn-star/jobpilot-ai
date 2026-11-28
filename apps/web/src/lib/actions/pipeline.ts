"use server";

/**
 * Server actions for the per-job agent crew.
 * startPipeline kicks off the agents in the background (our Node server is long-lived)
 * and returns immediately; the page polls getPipeline for progress.
 * In Phase 6 this moves to a proper job queue + worker for daily batches.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runPipeline } from "@/lib/agents/pipeline";
import type { ActionResult } from "@/lib/types";

const MAX_RUNS_PER_DAY = 10; // AI + web search cost guard per user
const STALE_RUN_MS = 10 * 60 * 1000; // a "running" pipeline untouched for 10 min is treated as dead (e.g. server restart)

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return { supabase, user };
}

export async function startPipeline(jobId: string, opts: { force?: boolean } = {}): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const admin = createAdminClient();

  // The job must be one of THIS user's matches
  const { data: match } = await supabase.from("job_matches").select("job_id").eq("user_id", user.id).eq("job_id", jobId).maybeSingle();
  if (!match) return { ok: false, error: "This job isn't in your matches." };

  const { data: existing } = await admin.from("job_pipelines").select("status, updated_at").eq("user_id", user.id).eq("job_id", jobId).maybeSingle();
  if (existing?.status === "running" && Date.now() - new Date(existing.updated_at).getTime() < STALE_RUN_MS) {
    return { ok: false, error: "The agents are already working on this job." };
  }

  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin.from("job_pipelines").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("updated_at", since);
  if ((count ?? 0) >= MAX_RUNS_PER_DAY && !existing) {
    return { ok: false, error: `Daily limit reached (${MAX_RUNS_PER_DAY} jobs per day). Try again tomorrow.` };
  }

  await admin.from("job_pipelines").upsert(
    { user_id: user.id, job_id: jobId, status: "queued", steps: {}, current_step: null, error: null },
    { onConflict: "user_id,job_id" },
  );
  await admin.from("job_matches").update({ status: "in_pipeline" }).eq("user_id", user.id).eq("job_id", jobId);

  // Fire and forget: runs in the background on our long-lived Node server
  void runPipeline(admin, user.id, jobId, opts).catch((e) => console.error("[startPipeline]", e));

  revalidatePath("/jobs");
  return { ok: true };
}

export interface PipelineView {
  status: "queued" | "running" | "done" | "failed";
  steps: Record<string, { status: string; started_at?: string; finished_at?: string; error?: string }>;
  current_step: string | null;
  error: string | null;
  updated_at: string;
}

export async function getPipeline(jobId: string): Promise<PipelineView | null> {
  const { supabase, user } = await requireUser();
  const { data } = await supabase
    .from("job_pipelines")
    .select("status, steps, current_step, error, updated_at")
    .eq("user_id", user.id)
    .eq("job_id", jobId)
    .maybeSingle<PipelineView>();
  return data ?? null;
}

/** A short-lived download link for the tailored PDF (private bucket). */
export async function getTailoredPdfUrl(jobId: string): Promise<ActionResult<{ url: string }>> {
  const { supabase, user } = await requireUser();
  const { data: v } = await supabase.from("resume_variants").select("pdf_path").eq("user_id", user.id).eq("job_id", jobId).maybeSingle();
  if (!v?.pdf_path) return { ok: false, error: "PDF not ready yet." };
  const { data, error } = await supabase.storage.from("tailored-resumes").createSignedUrl(v.pdf_path, 60 * 10);
  if (error || !data) return { ok: false, error: error?.message ?? "Could not create link" };
  return { ok: true, data: { url: data.signedUrl } };
}
