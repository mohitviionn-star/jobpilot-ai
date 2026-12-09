import { z } from "zod/v4";

/** Each user's own Autopilot rules (Phase 6). Defaults are only starting points. */
export const AutopilotSettingsSchema = z.object({
  enabled: z.boolean(),
  daily_count: z.number().int().min(1).max(10),
  run_hour: z.number().int().min(0).max(23),
  run_minute: z.number().int().min(0).max(59),
  min_score: z.number().int().min(0).max(100),
  run_search: z.boolean(),
  run_outreach: z.boolean(),
  person_cooldown_days: z.number().int().min(0).max(365),
  company_cooldown_days: z.number().int().min(0).max(365),
  /** how deeply the research agent studies each company (cost vs how personal the emails are) */
  research_depth: z.enum(["full", "light", "off"]),
  /** which Claude models do the work: best = Opus for resume/emails/research, economy = Haiku for everything */
  ai_quality: z.enum(["best", "economy"]),
});
export type ResearchDepth = AutopilotSettings["research_depth"];
export type AiQuality = AutopilotSettings["ai_quality"];
export type AutopilotSettings = z.infer<typeof AutopilotSettingsSchema>;

export const AUTOPILOT_DEFAULTS: AutopilotSettings = {
  enabled: false,
  daily_count: 3,
  run_hour: 7,
  run_minute: 0,
  min_score: 70,
  run_search: true,
  run_outreach: true,
  person_cooldown_days: 30,
  company_cooldown_days: 14,
  research_depth: "light",
  ai_quality: "economy",
};

export type AutopilotJobStatus = "queued" | "crew" | "outreach" | "done" | "failed";
export interface AutopilotJob {
  job_id: string;
  title: string;
  company: string;
  score: number;
  status: AutopilotJobStatus;
  drafts?: number;
  confirmed?: number;
  note?: string;
}
