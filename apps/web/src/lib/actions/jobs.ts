"use server";

import { revalidatePath } from "next/cache";
import { JOB_MATCH_STATUSES, type JobMatchStatus } from "@jobpilot/shared";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { scoreUnscoredMatches, SearchError } from "@/lib/jobs/run-search";
import type { ActionResult } from "@/lib/types";

/** "Score with AI": the AI reads the next batch of not-yet-scored matches (about 30–60 s). */
export async function scoreMoreMatches(): Promise<ActionResult<{ scored: number; remaining: number }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };
  try {
    const res = await scoreUnscoredMatches(createAdminClient(), user.id);
    revalidatePath("/jobs");
    return { ok: true, data: res };
  } catch (err) {
    if (err instanceof SearchError) return { ok: false, error: err.message };
    console.error("[scoreMoreMatches]", err);
    return { ok: false, error: "Scoring failed. Please try again." };
  }
}

/** Save / hide / mark applied. The database only lets users change the status column of their own matches. */
export async function setMatchStatus(jobId: string, status: JobMatchStatus): Promise<ActionResult> {
  if (!JOB_MATCH_STATUSES.includes(status) || status === "in_pipeline") return { ok: false, error: "Invalid status" };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in" };

  const { error } = await supabase.from("job_matches").update({ status }).eq("user_id", user.id).eq("job_id", jobId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/jobs");
  return { ok: true };
}
