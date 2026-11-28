import { z } from "zod/v4";

/** What kind of jobs the user wants. Used for filtering and ranking in Phase 3. */

export const WORK_MODES = ["remote", "hybrid", "onsite"] as const;
export const COMPANY_SIZES = ["startup", "small", "mid", "large", "enterprise"] as const;
export const SENIORITY_LEVELS = ["intern", "junior", "mid", "senior", "lead", "manager", "director", "executive"] as const;

export const BasicsSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required"),
  headline: z.string().trim().max(160).optional().default(""),
  location: z.string().trim().max(120).optional().default(""),
  timezone: z.string().trim().min(1),
  years_experience: z.coerce.number().min(0).max(60),
  seniority: z.enum(SENIORITY_LEVELS),
  target_roles: z.array(z.string().trim().min(1)).min(1, "Add at least one target role"),
});

export const PreferencesSchema = z.object({
  /** Ordered by priority: first item = most preferred */
  work_modes: z.array(z.enum(WORK_MODES)).min(1, "Pick at least one work mode"),
  locations: z.array(z.string().trim().min(1)),
  min_salary: z.coerce.number().min(0).nullable(),
  currency: z.string().length(3).default("INR"),
  company_sizes: z.array(z.enum(COMPANY_SIZES)),
  industries: z.array(z.string().trim().min(1)),
  excluded_companies: z.array(z.string().trim().min(1)),
  visa_required: z.boolean(),
  notice_period_days: z.coerce.number().min(0).max(365).nullable(),
});

export type Basics = z.infer<typeof BasicsSchema>;
export type Preferences = z.infer<typeof PreferencesSchema>;
export type WorkMode = (typeof WORK_MODES)[number];
