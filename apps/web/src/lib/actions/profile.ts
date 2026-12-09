"use server";

/**
 * Server actions for the profile: called from forms in the browser,
 * executed on the server. Every input is re-validated here with the shared
 * Zod schemas, and every query runs as the logged-in user (RLS applies).
 */
import { revalidatePath } from "next/cache";
import { BasicsSchema, PreferencesSchema, ResumeSchema, type Basics, type Preferences, type Resume } from "@jobpilot/shared";
import { createClient } from "@/lib/supabase/server";
import { parseResume, ResumeParseError, RESUME_MIME_TYPES } from "@/lib/ai/parse-resume";
import { withUserAi } from "@/lib/ai/anthropic";
import type { ActionResult, ResumeRow } from "@/lib/types";

const MAX_RESUME_BYTES = 10 * 1024 * 1024;

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return { supabase, user };
}

function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? "Please check the form";
}

export async function saveBasics(input: Basics): Promise<ActionResult> {
  const parsed = BasicsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase, user } = await requireUser();
  const { data: current } = await supabase.from("profiles").select("onboarding_step").eq("id", user.id).single();

  const { error } = await supabase
    .from("profiles")
    .update({ ...parsed.data, onboarding_step: Math.max(current?.onboarding_step ?? 0, 1) })
    .eq("id", user.id);

  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function savePreferences(input: Preferences): Promise<ActionResult> {
  const parsed = PreferencesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("preferences").upsert({ user_id: user.id, ...parsed.data });
  if (error) return { ok: false, error: error.message };

  const { data: current } = await supabase.from("profiles").select("onboarding_step").eq("id", user.id).single();
  await supabase
    .from("profiles")
    .update({ onboarding_step: Math.max(current?.onboarding_step ?? 0, 2) })
    .eq("id", user.id);

  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Called after the browser has uploaded the file to Storage.
 * Creates the resume row, sends the file to the AI parser, and makes it the
 * user's master resume when parsing succeeds.
 */
export async function processResume(file: {
  storagePath: string;
  fileName: string;
  mimeType: string;
  size: number;
}): Promise<ActionResult<ResumeRow>> {
  const { supabase, user } = await requireUser();

  // Security: users may only process files inside their own folder
  if (!file.storagePath.startsWith(`${user.id}/`)) return { ok: false, error: "Invalid file location" };
  if (!Object.values(RESUME_MIME_TYPES).includes(file.mimeType as never)) {
    return { ok: false, error: "Please upload a PDF or DOCX file." };
  }
  if (file.size > MAX_RESUME_BYTES) return { ok: false, error: "File is larger than 10 MB." };

  const { data: row, error: insertError } = await supabase
    .from("resumes")
    .insert({
      user_id: user.id,
      file_name: file.fileName,
      storage_path: file.storagePath,
      mime_type: file.mimeType,
      size_bytes: file.size,
      parse_status: "parsing",
    })
    .select()
    .single<ResumeRow>();
  if (insertError || !row) return { ok: false, error: insertError?.message ?? "Could not save resume" };

  const { data: blob, error: downloadError } = await supabase.storage.from("resumes").download(file.storagePath);
  if (downloadError || !blob) {
    await supabase.from("resumes").update({ parse_status: "failed", parse_error: "Download failed" }).eq("id", row.id);
    return { ok: false, error: "Could not read the uploaded file." };
  }

  try {
    const bytes = Buffer.from(await blob.arrayBuffer());
    const parsedResume = await withUserAi(supabase, user.id, () => parseResume(bytes, file.mimeType));

    // Make this the master resume (only one allowed per user)
    await supabase.from("resumes").update({ is_master: false }).eq("user_id", user.id).eq("is_master", true);
    const { data: updated, error: updateError } = await supabase
      .from("resumes")
      .update({ parse_status: "parsed", parse_error: null, parsed_json: parsedResume, is_master: true })
      .eq("id", row.id)
      .select()
      .single<ResumeRow>();
    if (updateError || !updated) return { ok: false, error: updateError?.message ?? "Could not save parsed resume" };

    // Fill empty profile fields from the resume (never overwrite what the user typed)
    const { data: profile } = await supabase
      .from("profiles")
      .select("headline, location, years_experience, onboarding_step")
      .eq("id", user.id)
      .single();
    await supabase
      .from("profiles")
      .update({
        headline: profile?.headline || parsedResume.headline,
        location: profile?.location || parsedResume.location,
        years_experience: profile?.years_experience ?? parsedResume.total_years_experience,
        onboarding_step: Math.max(profile?.onboarding_step ?? 0, 3),
      })
      .eq("id", user.id);

    revalidatePath("/", "layout");
    return { ok: true, data: updated };
  } catch (err) {
    const message =
      err instanceof ResumeParseError ? err.message : "Something went wrong while reading your resume. Please try again.";
    console.error("[processResume]", err);
    await supabase.from("resumes").update({ parse_status: "failed", parse_error: message }).eq("id", row.id);
    return { ok: false, error: message };
  }
}

export async function updateResumeData(resumeId: string, data: Resume): Promise<ActionResult> {
  const parsed = ResumeSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("resumes")
    .update({ parsed_json: parsed.data })
    .eq("id", resumeId)
    .eq("user_id", user.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/profile");
  return { ok: true };
}

export async function completeOnboarding(): Promise<ActionResult> {
  const { supabase, user } = await requireUser();

  const { count } = await supabase
    .from("resumes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_master", true);
  if (!count) return { ok: false, error: "Please upload your resume first." };

  const { error } = await supabase.from("profiles").update({ onboarding_done: true, onboarding_step: 3 }).eq("id", user.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/", "layout");
  return { ok: true };
}
