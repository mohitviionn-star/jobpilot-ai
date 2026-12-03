"use server";

/**
 * Server actions for the outreach agents (find contacts → write emails → Gmail drafts).
 * Same pattern as the Phase 4 pipeline: start in the background, the page polls for progress.
 */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { launchOutreach } from "@/lib/agents/launch";
import { draftForContact } from "@/lib/agents/outreach";
import type { ActionResult } from "@/lib/types";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return { supabase, user };
}

export async function startOutreach(jobId: string, opts: { force?: boolean } = {}): Promise<ActionResult> {
  const { user } = await requireUser();
  // checks (PDF ready, Gmail connected, daily limit, not running) + background start live in lib/agents/launch.ts
  const res = await launchOutreach(createAdminClient(), user.id, jobId, opts);
  if (res.ok) revalidatePath(`/jobs/${jobId}`);
  return res;
}

/** "Draft email" on one contact card: an extra draft the user asked for (waits ~20–40 s for the AI). */
export async function draftContactEmail(jobId: string, contactId: string): Promise<ActionResult> {
  const { user } = await requireUser();
  const res = await draftForContact(createAdminClient(), user.id, jobId, contactId);
  if (res.ok) revalidatePath(`/jobs/${jobId}`);
  return res;
}

export interface OutreachRunView {
  status: "queued" | "running" | "done" | "failed";
  steps: Record<string, { status: string; error?: string }>;
  current_step: string | null;
  error: string | null;
  summary: { contacts?: number; confirmed?: number; drafts?: number; hunter_calls?: number; apollo_calls?: number; notes?: string[] };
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
