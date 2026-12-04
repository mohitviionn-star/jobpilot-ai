"use server";

/**
 * Saved LinkedIn searches: the user pastes a LinkedIn job-search URL once.
 * We only read the FILTERS from the URL (we never fetch LinkedIn) and run the same search
 * through JSearch with every job search / Autopilot run, at most once a day per URL.
 */
import { revalidatePath } from "next/cache";
import {
  describeLinkedInFilters,
  editLinkedInFilters,
  jsearchConfigured,
  LinkedInUrlError,
  parseLinkedInSearchUrl,
  type LinkedInFilters,
  type LinkedInWorkMode,
} from "@jobpilot/jobs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "@/lib/types";

const MAX_SEARCHES = 3;

export interface LinkedInSearchView {
  id: string;
  url: string;
  label: string;
  filters: LinkedInFilters;
  enabled: boolean;
  last_run_at: string | null;
  last_found: number | null;
  last_error: string | null;
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return { supabase, user };
}

export async function listLinkedInSearches(): Promise<LinkedInSearchView[]> {
  const { supabase, user } = await requireUser();
  const { data } = await supabase
    .from("linkedin_searches")
    .select("id, url, label, filters, enabled, last_run_at, last_found, last_error")
    .eq("user_id", user.id)
    .order("created_at");
  return (data ?? []) as LinkedInSearchView[];
}

export async function addLinkedInSearch(url: string): Promise<ActionResult<LinkedInSearchView>> {
  const { user } = await requireUser();
  if (!jsearchConfigured()) return { ok: false, error: "LinkedIn listings need the JSearch source, which isn't set up on this server yet." };
  let filters: LinkedInFilters;
  try {
    filters = parseLinkedInSearchUrl(url);
  } catch (err) {
    return { ok: false, error: err instanceof LinkedInUrlError ? err.message : "Couldn't read that link." };
  }
  const admin = createAdminClient();
  const { count } = await admin.from("linkedin_searches").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  if ((count ?? 0) >= MAX_SEARCHES) return { ok: false, error: `You can save up to ${MAX_SEARCHES} LinkedIn searches. Delete one to add another.` };

  const { data, error } = await admin
    .from("linkedin_searches")
    .insert({ user_id: user.id, url: url.trim(), label: describeLinkedInFilters(filters), filters })
    .select("id, url, label, filters, enabled, last_run_at, last_found, last_error")
    .single();
  if (error) return { ok: false, error: "Couldn't save the search. Please try again." };
  revalidatePath("/jobs");
  return { ok: true, data: data as LinkedInSearchView };
}

export async function setLinkedInSearchEnabled(id: string, enabled: boolean): Promise<ActionResult> {
  const { user } = await requireUser();
  const { error } = await createAdminClient().from("linkedin_searches").update({ enabled }).eq("id", id).eq("user_id", user.id);
  if (error) return { ok: false, error: "Couldn't update it. Please try again." };
  revalidatePath("/jobs");
  return { ok: true };
}

/**
 * Fix a saved search's work mode / location by hand (LinkedIn's AI search often leaves them out of the URL).
 * It runs again with the next search instead of waiting for its daily slot.
 */
export async function updateLinkedInSearch(id: string, edit: { workModes: LinkedInWorkMode[]; location: string | null }): Promise<ActionResult<LinkedInSearchView>> {
  const { user } = await requireUser();
  const admin = createAdminClient();
  const { data: row } = await admin.from("linkedin_searches").select("filters").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!row) return { ok: false, error: "That search no longer exists." };
  const filters = editLinkedInFilters(row.filters as LinkedInFilters, edit);
  const { data, error } = await admin
    .from("linkedin_searches")
    .update({ filters, label: describeLinkedInFilters(filters), last_run_at: null, last_error: null })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id, url, label, filters, enabled, last_run_at, last_found, last_error")
    .single();
  if (error) return { ok: false, error: "Couldn't save the change. Please try again." };
  revalidatePath("/jobs");
  return { ok: true, data: data as LinkedInSearchView };
}

export async function deleteLinkedInSearch(id: string): Promise<ActionResult> {
  const { user } = await requireUser();
  const { error } = await createAdminClient().from("linkedin_searches").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { ok: false, error: "Couldn't delete it. Please try again." };
  revalidatePath("/jobs");
  return { ok: true };
}
