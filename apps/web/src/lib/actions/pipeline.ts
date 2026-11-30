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
import { launchPipeline } from "@/lib/agents/launch";
import type { ActionResult } from "@/lib/types";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return { supabase, user };
}

export async function startPipeline(jobId: string, opts: { force?: boolean } = {}): Promise<ActionResult> {
  const { user } = await requireUser();
  // checks (your match, daily limit, not already running) + background start live in lib/agents/launch.ts
  const res = await launchPipeline(createAdminClient(), user.id, jobId, opts);
  if (res.ok) revalidatePath("/jobs");
  return res;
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
