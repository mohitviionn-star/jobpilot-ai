import type { Resume } from "@jobpilot/shared";

/** Row shapes of our database tables (see supabase/migrations). */

export interface ProfileRow {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  headline: string | null;
  location: string | null;
  timezone: string;
  years_experience: number | null;
  seniority: string | null;
  target_roles: string[];
  onboarding_step: number;
  onboarding_done: boolean;
}

export interface PreferencesRow {
  user_id: string;
  work_modes: ("remote" | "hybrid" | "onsite")[];
  locations: string[];
  min_salary: number | null;
  currency: string;
  company_sizes: string[];
  industries: string[];
  excluded_companies: string[];
  visa_required: boolean;
  notice_period_days: number | null;
}

export interface ResumeRow {
  id: string;
  user_id: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  is_master: boolean;
  parse_status: "pending" | "parsing" | "parsed" | "failed";
  parse_error: string | null;
  parsed_json: Resume | null;
  created_at: string;
  updated_at: string;
}

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
