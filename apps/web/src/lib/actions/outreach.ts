"use server";

/**
 * Server actions for the outreach agents (find contacts → write emails → Gmail drafts).
 * Same pattern as the Phase 4 pipeline: start in the background, the page polls for progress.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runOutreach } from "@/lib/agents/outreach";
import type { ActionResult } from "@/lib/types";

const MAX_RUNS_PER_DAY = 10;
const STALE_RUN_MS = 10 * 60 * 1000;

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return { supabase, user };
}

export async function startOutreach(jobId: string, opts: { force?: boolean } = {}): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const admin = createAdminClient();

  const { data: variant } = await supabase.from("resume_variants").select("pdf_path").eq("user_id", user.id).eq("job_id", jobId).maybeSingle();
  if (!variant?.pdf_path) return { ok: false, error: "Run the AI agents first, so there's a tailored resume PDF to attach." };

  const { count: gmail } = await supabase.from("connections").select("provider", { count: "exact", head: true }).eq("user_id", user.id).eq("provider", "gmail").eq("status", "connected");
  if (!gmail) return { ok: false, error: "Connect Gmail first (Connectors page), so JobPilot can save drafts." };

  const { data: existing } = await admin.from("outreach_runs").select("status, updated_at").eq("user_id", user.id).eq("job_id", jobId).maybeSingle();
  if (existing?.status === "running" && Date.now() - new Date(existing.updated_at).getTime() < STALE_RUN_MS) {
    return { ok: false, error: "Outreach is already running for this job." };
  }
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin.from("outreach_runs").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("updated_at", since);
  if ((count ?? 0) >= MAX_RUNS_PER_DAY && !existing) return { ok: false, error: `Daily limit reached (${MAX_RUNS_PER_DAY} outreach runs per day).` };

  await admin.from("outreach_runs").upsert(
    { user_id: user.id, job_id: jobId, status: "queued", steps: {}, current_step: null, error: null, summary: {} },
    { onConflict: "user_id,job_id" },
  );
  void runOutreach(admin, user.id, jobId, opts).catch((e) => console.error("[startOutreach]", e));
  revalidatePath(`/jobs/${jobId}`);
  return { ok: true };
}

export interface OutreachRunView {
  status: "queued" | "running" | "done" | "failed";
  steps: Record<string, { status: string; error?: string }>;
  current_step: string | null;
  error: string | null;
  summary: { contacts?: number; confirmed?: number; drafts?: number; hunter_calls?: number; notes?: string[] };
  updated_at: string;
}

export interface ContactView {
  id: string;
  name: string;
  title: string | null;
  source: string;
  email: string | null;
  email_status: "verified" | "published" | "likely" | "unverified" | "none";
  email_note: string | null;
  evidence_url: string | null;
  linkedin_url: string | null;
  is_generic: boolean;
  rank: number | null;
  reasoning: string | null;
  draft: { subject: string; body_text: string; status: string; gmail_message_id: string | null; review_notes: string[] } | null;
}

export async function getOutreach(jobId: string): Promise<{ run: OutreachRunView | null; contacts: ContactView[] }> {
  const { supabase, user } = await requireUser();
  const [{ data: run }, { data: people }, { data: emails }] = await Promise.all([
    supabase.from("outreach_runs").select("status, steps, current_step, error, summary, updated_at").eq("user_id", user.id).eq("job_id", jobId).maybeSingle<OutreachRunView>(),
    supabase
      .from("decision_makers")
      .select("id, name, title, source, email, email_status, email_note, evidence_url, linkedin_url, is_generic, rank, reasoning")
      .eq("user_id", user.id)
      .eq("job_id", jobId)
      .order("rank"),
    supabase.from("outreach_emails").select("decision_maker_id, subject, body_text, status, gmail_message_id, review_notes").eq("user_id", user.id).eq("job_id", jobId),
  ]);
  const contacts = (people ?? []).map((p) => {
    const e = emails?.find((x) => x.decision_maker_id === p.id);
    return { ...p, draft: e ? { subject: e.subject, body_text: e.body_text, status: e.status, gmail_message_id: e.gmail_message_id, review_notes: e.review_notes as string[] } : null } as ContactView;
  });
  return { run: run ?? null, contacts };
}
