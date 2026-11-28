import { z } from "zod/v4";

/** What the AI matcher returns for each job it scores. */
export const JobScoreSchema = z.object({
  job_ref: z.string().describe("The ref attribute of the <job> being scored, e.g. 'J3'"),
  score: z.number().int().describe("0-100 overall fit, using the rubric"),
  verdict: z.string().describe("One short sentence summarising the fit, addressed to the candidate"),
  reasons: z.array(z.string()).describe("Up to 3 concrete reasons it fits, citing the candidate's real experience"),
  gaps: z.array(z.string()).describe("Up to 3 honest gaps or risks (missing skills, seniority, location/visa eligibility)"),
  work_mode: z.enum(["remote", "hybrid", "onsite", "unknown"]).describe("Work mode as stated or clearly implied by the posting"),
  location_eligible: z.boolean().describe("false if the posting restricts candidates to regions/countries the candidate isn't in"),
});

export const JobScoreBatchSchema = z.object({
  results: z.array(JobScoreSchema),
});

export type JobScore = z.infer<typeof JobScoreSchema>;

export const JOB_MATCH_STATUSES = ["new", "saved", "hidden", "applied", "in_pipeline"] as const;
export type JobMatchStatus = (typeof JOB_MATCH_STATUSES)[number];
