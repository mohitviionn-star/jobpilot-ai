"use server";

/** Autopilot settings + "Run now" + run history. */
import { revalidatePath } from "next/cache";
import { AUTOPILOT_DEFAULTS, AutopilotSettingsSchema, type AutopilotJob, type AutopilotSettings } from "@jobpilot/shared";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { claimRun, runAutopilot } from "@/lib/autopilot/run";
import { localNow } from "@/lib/autopilot/time";
import { BEST_ALLOWED, effectiveQuality } from "@/lib/ai/anthropic";
import type { ActionResult } from "@/lib/types";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return { supabase, user };
}

export interface AutopilotRunView {
  id: string;
  run_date: string;
  trigger: "schedule" | "manual";
  status: "running" | "done" | "failed";
  phase: string | null;
  jobs: AutopilotJob[];
  summary: { new_matches?: number; picked?: number; drafts?: number; manual?: number; failed?: number; notes?: string[] };
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

export async function getAutopilot(): Promise<{ settings: AutopilotSettings; runs: AutopilotRunView[]; timezone: string; today: string; bestAllowed: boolean }> {
  const { supabase, user } = await requireUser();
  const [{ data: s }, { data: runs }, { data: profile }] = await Promise.all([
    supabase.from("autopilot_settings").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("autopilot_runs").select("*").eq("user_id", user.id).order("run_date", { ascending: false }).limit(14),
    supabase.from("profiles").select("timezone").eq("id", user.id).single(),
  ]);
  const { date, timeZone } = localNow(profile?.timezone);
  const saved = { ...AUTOPILOT_DEFAULTS, ...Object.fromEntries(Object.entries(s ?? {}).filter(([k]) => k in AUTOPILOT_DEFAULTS)) } as AutopilotSettings;
  // show what really runs: if the server locks "Best" off, the page shows Economy
  const settings = { ...saved, ai_quality: effectiveQuality(saved.ai_quality) };
  return { settings, runs: (runs ?? []) as AutopilotRunView[], timezone: timeZone, today: date, bestAllowed: BEST_ALLOWED };
}

export async function saveAutopilotSettings(input: AutopilotSettings): Promise<ActionResult> {
  const { user } = await requireUser();
  const parsed = AutopilotSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Some settings are out of range." };
  if (parsed.data.ai_quality === "best" && !BEST_ALLOWED) return { ok: false, error: "Best quality is turned off on this server. Please choose Economy." };
  // Written by the server (user verified above, values validated by Zod). A browser-role upsert fails here,
  // because "insert or update" also re-writes user_id, which users aren't allowed to update.
  const { error } = await createAdminClient().from("autopilot_settings").upsert({ user_id: user.id, ...parsed.data }, { onConflict: "user_id" });
  if (error) {
    console.error("[autopilot] save settings", error);
    return { ok: false, error: "Could not save your settings. Please try again." };
  }
  revalidatePath("/autopilot");
  return { ok: true };
}

/** Run today's Autopilot right now (in the background). */
export async function runAutopilotNow(): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const { count: resumes } = await supabase.from("resumes").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("is_master", true);
  if (!resumes) return { ok: false, error: "Upload your resume first (Profile → Resume)." };
  const admin = createAdminClient();
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", user.id).single();
  const runId = await claimRun(admin, user.id, localNow(profile?.timezone).date, "manual");
  if (!runId) return { ok: false, error: "Autopilot is already running. Watch its progress below." };
  void runAutopilot(admin, user.id, runId).catch((e) => console.error("[runAutopilotNow]", e));
  revalidatePath("/autopilot");
  return { ok: true };
}
