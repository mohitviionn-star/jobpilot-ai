import { countryInfo, remoteOpenTo } from "./regions";
import type { NormalizedJob, WorkMode } from "./types";

/**
 * Cheap, rule-based steps that run BEFORE the AI (free and instant):
 *  1. hardFilter: drop jobs that break THIS user's non-negotiables
 *  2. preScore:   keyword overlap + THIS user's work-mode ranking, to pick which jobs get an AI look
 * Everything comes from the user's own profile; nothing is hard-coded to one person.
 */

export interface CandidateFilters {
  /** the user's work modes IN THEIR PRIORITY ORDER (index 0 = most wanted) */
  workModes: Exclude<WorkMode, "unknown">[];
  locations: string[];
  /** user's country code (e.g. "in"), used to check remote-job eligibility */
  country: string;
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
  const country = countryInfo(f.country);

  const kept = jobs.filter((job) => {
    const company = job.companyName.toLowerCase();
    if (excluded.some((e) => company.includes(e))) return drop("excluded company"), false;

    if (job.postedAt && job.postedAt.getTime() < oldest) return drop("too old"), false;

    // Work mode: unknown is kept (the AI judges it)
    if (job.workMode !== "unknown" && !f.workModes.includes(job.workMode)) return drop(`${job.workMode} not wanted`), false;

    // Remote jobs that only hire in OTHER regions (e.g. "USA only" for someone in India)
    if (job.workMode === "remote" && !remoteOpenTo(job.location, country)) return drop(`remote but not open to ${country.name}`), false;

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

/** Bonus by the user's OWN work-mode ranking: their #1 mode gets the most. */
const RANK_BONUS = [18, 10, 4];
const UNKNOWN_MODE_BONUS = 3; // many listings don't state a mode; small nudge only

export function workModeBonus(job: NormalizedJob, rankedModes: readonly string[]): number {
  if (job.workMode === "unknown") return UNKNOWN_MODE_BONUS;
  const rank = rankedModes.indexOf(job.workMode);
  return rank >= 0 ? (RANK_BONUS[rank] ?? 0) : 0;
}

/**
 * Choose which jobs get the limited AI-scoring places, FAIRLY across the user's own
 * work-mode ranking: e.g. remote > hybrid -> ~60% / 40%; 3 modes -> 50/30/20.
 * The #1 mode is favoured but lower-ranked modes are never locked out.
 * Unused places (a mode with few jobs) flow to the other modes.
 * Remote vs "local" (hybrid/onsite/unknown-in-the-user's-area) are the buckets.
 */
const SHARES: Record<number, number[]> = { 1: [1], 2: [0.6, 0.4], 3: [0.5, 0.3, 0.2] };

export function pickForScoring<T extends { job: NormalizedJob; score: number }>(ranked: T[], rankedModes: readonly string[], slots: number): T[] {
  const bucketOf = (j: NormalizedJob) => (j.workMode === "remote" ? "remote" : "local");
  // bucket order follows the user's ranking (hybrid/onsite both map to "local")
  const order: string[] = [];
  for (const m of rankedModes) {
    const b = m === "remote" ? "remote" : "local";
    if (!order.includes(b)) order.push(b);
  }
  if (order.length <= 1) return [...ranked].sort((a, b) => b.score - a.score).slice(0, slots);

  const shares = SHARES[order.length] ?? SHARES[2];
  const byBucket = new Map(order.map((b) => [b, ranked.filter((r) => bucketOf(r.job) === b).sort((a, b) => b.score - a.score)]));
  const chosen: T[] = [];
  order.forEach((b, i) => chosen.push(...byBucket.get(b)!.slice(0, Math.round(slots * shares[i]))));
  // fill any leftover places with the best remaining jobs, whatever their mode
  const rest = ranked.filter((r) => !chosen.includes(r)).sort((a, b) => b.score - a.score);
  return [...chosen, ...rest].slice(0, slots);
}

/** Keyword score: role words in the title count most, resume skills in the text, freshness, and the user's mode ranking. */
export function preScore(job: NormalizedJob, targetRoles: string[], skills: string[], rankedModes: readonly string[] = []): number {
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

  return score + workModeBonus(job, rankedModes);
}
