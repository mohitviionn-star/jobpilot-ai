import type { NormalizedJob, WorkMode } from "./types";

/**
 * Cheap, rule-based steps that run BEFORE the AI (free and instant):
 *  1. hardFilter: drop jobs that break the user's non-negotiables
 *  2. preScore:   keyword overlap, to pick which jobs are worth an AI look
 */

export interface CandidateFilters {
  workModes: Exclude<WorkMode, "unknown">[];
  locations: string[];
  excludedCompanies: string[];
  minSalary: number | null;
  salaryCurrency: string | null;
  maxAgeDays: number;
}

export interface FilterOutcome {
  kept: NormalizedJob[];
  dropped: { reason: string; count: number }[];
}

export function hardFilter(jobs: NormalizedJob[], f: CandidateFilters): FilterOutcome {
  const reasons = new Map<string, number>();
  const drop = (r: string) => reasons.set(r, (reasons.get(r) ?? 0) + 1);
  const excluded = f.excludedCompanies.map((c) => c.toLowerCase().trim()).filter(Boolean);
  const locs = f.locations.map((l) => l.toLowerCase().trim()).filter(Boolean);
  const oldest = Date.now() - f.maxAgeDays * 86_400_000;

  const kept = jobs.filter((job) => {
    const company = job.companyName.toLowerCase();
    if (excluded.some((e) => company.includes(e))) return drop("excluded company"), false;

    if (job.postedAt && job.postedAt.getTime() < oldest) return drop("too old"), false;

    // Work mode: unknown is kept (the AI judges it)
    if (job.workMode !== "unknown" && !f.workModes.includes(job.workMode)) return drop(`${job.workMode} not wanted`), false;

    // Location only matters for jobs you'd have to travel to
    if ((job.workMode === "onsite" || job.workMode === "hybrid") && locs.length && job.location) {
      const where = job.location.toLowerCase();
      if (!locs.some((l) => where.includes(l) || l.includes(where.split(",")[0].trim()))) return drop("outside your locations"), false;
    }

    // Salary: only when the job states one, in the same currency
    if (f.minSalary && job.salaryMax && job.salaryCurrency && f.salaryCurrency && job.salaryCurrency === f.salaryCurrency) {
      if (job.salaryMax < f.minSalary) return drop("below your salary"), false;
    }
    return true;
  });

  return { kept, dropped: [...reasons].map(([reason, count]) => ({ reason, count })) };
}

const STOP = new Set(["and", "the", "for", "with", "senior", "junior", "lead", "sr", "jr", "of", "in", "a", "to", "ii", "iii"]);

function tokens(s: string) {
  return s
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .filter((t) => t.length > 1 && !STOP.has(t));
}

/** 0..100-ish keyword score: role words in the title count most, skills in the text count too. */
export function preScore(job: NormalizedJob, targetRoles: string[], skills: string[]): number {
  const title = job.title.toLowerCase();
  const text = `${title} ${job.description.slice(0, 6000).toLowerCase()}`;
  const roleTokens = new Set(targetRoles.flatMap(tokens));
  let score = 0;

  for (const role of targetRoles) if (title.includes(role.toLowerCase())) score += 40;
  for (const t of roleTokens) if (title.includes(t)) score += 8;

  let skillHits = 0;
  for (const s of skills) {
    const k = s.toLowerCase().trim();
    if (k.length > 1 && text.includes(k)) skillHits++;
  }
  score += Math.min(40, skillHits * 4);

  // fresher postings get a small boost
  if (job.postedAt) {
    const days = (Date.now() - job.postedAt.getTime()) / 86_400_000;
    if (days < 3) score += 6;
    else if (days < 10) score += 3;
  }
  return score;
}
