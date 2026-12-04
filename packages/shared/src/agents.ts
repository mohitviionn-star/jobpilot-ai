import { z } from "zod/v4";

/** Research agent output: a company brief used by the resume tailor and (Phase 5) the email writer. */
export const CompanyBriefSchema = z.object({
  company_name: z.string(),
  website: z.string().nullable(),
  one_liner: z.string().describe("What the company does, in one plain sentence"),
  products: z.array(z.string()).describe("Main products/services (max 5)"),
  industry: z.string().nullable(),
  size_and_stage: z.string().nullable().describe("e.g. '200-500 employees, Series B' if known"),
  headquarters: z.string().nullable(),
  recent_news: z.array(z.object({ headline: z.string(), date: z.string().nullable(), why_it_matters: z.string() })).describe("Up to 4 recent, verifiable items"),
  tech_stack: z.array(z.string()).describe("Technologies the company/team uses, if found"),
  culture_and_values: z.array(z.string()).describe("Up to 4 points, only if evidenced"),
  role_context: z.string().describe("What this specific team/role likely works on, based on the job post + research"),
  talking_points: z.array(z.string()).describe("3-5 specific ways the CANDIDATE's real experience connects to this company/role"),
  red_flags: z.array(z.string()).describe("Anything worth checking (layoffs, very negative reviews, unclear role). Empty if none."),
  sources: z.array(z.object({ title: z.string(), url: z.string() })).describe("URLs actually used"),
  confidence: z.enum(["high", "medium", "low"]).describe("How much reliable information was found"),
});
export type CompanyBrief = z.infer<typeof CompanyBriefSchema>;

/**
 * Resume tailor output. The AI returns ONLY the parts it may change.
 * Code merges this with the master resume, so companies, titles, dates and education can never change.
 */
export const TailorOutputSchema = z.object({
  headline: z.string().describe("Headline adapted to the target role, truthful to the candidate's experience"),
  summary: z.string().describe("3-4 sentence summary emphasising relevant real experience"),
  skills_ordered: z.array(z.string()).describe("The candidate's EXISTING skills, most relevant to this job first. Do not add new skills."),
  experience: z
    .array(
      z.object({
        index: z.number().int().describe("Index of the role in the master resume's experience list"),
        bullets: z.array(z.string()).describe("Rewritten/reordered bullets. Same facts and numbers, clearer emphasis. May drop irrelevant bullets."),
      }),
    )
    .describe("One entry per master experience item, same indexes"),
  jd_keywords: z.array(z.string()).describe("10-20 important skills/keywords from the job description"),
  change_log: z.array(z.string()).describe("Plain-English list of what was changed and why"),
});
export type TailorOutput = z.infer<typeof TailorOutputSchema>;

// ------------------------------------------------------------------ Phase 5: outreach

/** People + published emails found by web research. Code re-checks every email against its page. */
export const WebPeopleSchema = z.object({
  company_website: z.string().nullable().describe("The company's OWN official website, e.g. 'https://mercor.com' (not a job board or LinkedIn page)"),
  people: z
    .array(
      z.object({
        name: z.string(),
        title: z.string().nullable(),
        linkedin_url: z.string().nullable().describe("Public profile URL if found"),
        evidence_url: z.string().nullable().describe("Page where this person was found"),
      }),
    )
    .describe("Real people currently at the company, found on public pages. Max 8."),
  published_emails: z
    .array(
      z.object({
        email: z.string(),
        purpose: z.string().describe("e.g. 'careers', 'HR', 'hiring manager (named)', 'general contact'"),
        person_name: z.string().nullable().describe("If the page ties this email to a named person"),
        source_url: z.string().describe("Exact page where the email is printed"),
      }),
    )
    .describe("Emails the company itself publishes, copied exactly. Never constructed or guessed."),
});
export type WebPeople = z.infer<typeof WebPeopleSchema>;

/** AI ranking of candidate contacts for one job. */
export const RankedPeopleSchema = z.object({
  picks: z
    .array(z.object({ candidate_ref: z.string(), rank: z.number().int(), reasoning: z.string().describe("One sentence: why this person for this role") }))
    .describe("Best 3 people to contact (or fewer if fewer are relevant), rank 1 = best"),
});

/** One outreach email written by the AI. */
export const OutreachEmailSchema = z.object({
  subject: z.string().describe("Specific, under 9 words, no clickbait"),
  greeting: z.string().describe("e.g. 'Hi Priya,'"),
  paragraphs: z.array(z.string()).describe("2-4 short paragraphs, 120-180 words total"),
  sign_off: z.string().describe("e.g. 'Best regards,'"),
});
export type OutreachEmail = z.infer<typeof OutreachEmailSchema>;

export const PIPELINE_STEPS = ["research", "tailor", "pdf"] as const;
export const OUTREACH_STEPS = ["find_people", "write_emails", "gmail_drafts"] as const;
export type OutreachStep = (typeof OUTREACH_STEPS)[number];
export type PipelineStep = (typeof PIPELINE_STEPS)[number];
/** "skipped" = switched off by the user's settings (e.g. company research = Off) */
export type StepStatus = "pending" | "running" | "done" | "failed" | "skipped";
export interface StepState {
  status: StepStatus;
  started_at?: string;
  finished_at?: string;
  error?: string;
}
