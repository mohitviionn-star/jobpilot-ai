import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runPipeline } from "./pipeline";
import { runOutreach } from "./outreach";
import type { ActionResult } from "@/lib/types";

/**
 * Starting the agents, with all the safety checks in ONE place.
 * Used by the app's buttons (server actions) and by the MCP tools (Copilot, Claude Code).
 * Both run in the background on our long-lived server; callers poll for progress.
 */

const MAX_PIPELINES_PER_DAY = 10; // AI + web search cost guard per user
const MAX_OUTREACH_PER_DAY = 10;
const STALE_RUN_MS = 10 * 60 * 1000; // a "running" row untouched for 10 min is treated as dead (e.g. server restart)

export async function launchPipeline(admin: SupabaseClient, userId: string, jobId: string, opts: { force?: boolean } = {}): Promise<ActionResult> {
  const { data: match } = await admin.from("job_matches").select("job_id").eq("user_id", userId).eq("job_id", jobId).maybeSingle();
  if (!match) return { ok: false, error: "This job isn't in your matches." };

  const { data: existing } = await admin.from("job_pipelines").select("status, updated_at").eq("user_id", userId).eq("job_id", jobId).maybeSingle();
  if (existing?.status === "running" && Date.now() - new Date(existing.updated_at).getTime() < STALE_RUN_MS) {
    return { ok: false, error: "The agents are already working on this job." };
  }
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin.from("job_pipelines").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("updated_at", since);
  if ((count ?? 0) >= MAX_PIPELINES_PER_DAY && !existing) {
    return { ok: false, error: `Daily limit reached (${MAX_PIPELINES_PER_DAY} jobs per day). Try again tomorrow.` };
  }

  await admin.from("job_pipelines").upsert(
    { user_id: userId, job_id: jobId, status: "queued", steps: {}, current_step: null, error: null },
    { onConflict: "user_id,job_id" },
  );
  await admin.from("job_matches").update({ status: "in_pipeline" }).eq("user_id", userId).eq("job_id", jobId).neq("status", "applied");
  void runPipeline(admin, userId, jobId, opts).catch((e) => console.error("[launchPipeline]", e));
  return { ok: true };
}

export async function launchOutreach(admin: SupabaseClient, userId: string, jobId: string, opts: { force?: boolean } = {}): Promise<ActionResult> {
  const { data: variant } = await admin.from("resume_variants").select("pdf_path").eq("user_id", userId).eq("job_id", jobId).maybeSingle();
  if (!variant?.pdf_path) return { ok: false, error: "Run the AI agents first, so there's a tailored resume PDF to attach." };

  const { count: gmail } = await admin.from("connections").select("provider", { count: "exact", head: true }).eq("user_id", userId).eq("provider", "gmail").eq("status", "connected");
  if (!gmail) return { ok: false, error: "Connect Gmail first (Connectors page), so JobPilot can save drafts." };

  const { data: existing } = await admin.from("outreach_runs").select("status, updated_at").eq("user_id", userId).eq("job_id", jobId).maybeSingle();
  if (existing?.status === "running" && Date.now() - new Date(existing.updated_at).getTime() < STALE_RUN_MS) {
    return { ok: false, error: "Outreach is already running for this job." };
  }
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin.from("outreach_runs").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("updated_at", since);
  if ((count ?? 0) >= MAX_OUTREACH_PER_DAY && !existing) return { ok: false, error: `Daily limit reached (${MAX_OUTREACH_PER_DAY} outreach runs per day).` };

  await admin.from("outreach_runs").upsert(
    { user_id: userId, job_id: jobId, status: "queued", steps: {}, current_step: null, error: null, summary: {} },
    { onConflict: "user_id,job_id" },
  );
  void runOutreach(admin, userId, jobId, opts).catch((e) => console.error("[launchOutreach]", e));
  return { ok: true };
}
