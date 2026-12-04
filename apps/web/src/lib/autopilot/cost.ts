import type { AutopilotSettings } from "@jobpilot/shared";

/**
 * Rough Claude API cost of one Autopilot run, from the user's own settings.
 * Numbers are estimates measured from real runs (Dec 2026 prices: Opus 5.5 $4/$20, Sonnet 5.5 $2/$10,
 * Haiku 5.5 $0.10/$0.50 per million tokens, web search $0.01). Update here if prices or steps change.
 */
export const COST = {
  research: { full: 0.5, light: 0.13, off: 0 },
  tailor: 0.15, // tailored resume (+ PDF, which is free)
  outreach: 0.35, // finding people ~$0.17 + 3 emails ~$0.18
  scoring: { search: 0.22, backlog: 0.23 }, // per run: scoring new matches; extra batch only on short days
  apolloCreditsPerJob: 3,
} as const;

export interface CostEstimate {
  perJob: number;
  parts: { label: string; amount: number }[];
  runLow: number;
  runHigh: number;
  monthLow: number;
  monthHigh: number;
  apolloCredits: number;
}

export function estimateRunCost(s: Pick<AutopilotSettings, "daily_count" | "research_depth" | "run_outreach" | "run_search">): CostEstimate {
  const parts = [
    { label: "research", amount: COST.research[s.research_depth] },
    { label: "resume", amount: COST.tailor },
    ...(s.run_outreach ? [{ label: "people + emails", amount: COST.outreach }] : []),
  ].filter((p) => p.amount > 0);
  const perJob = parts.reduce((n, p) => n + p.amount, 0);
  const jobs = perJob * s.daily_count;
  // scoring: new matches only when searching; the backlog batch runs only on days short of good matches
  const runLow = jobs + (s.run_search ? COST.scoring.search : 0);
  const runHigh = jobs + (s.run_search ? COST.scoring.search : 0) + COST.scoring.backlog;
  return {
    perJob,
    parts,
    runLow,
    runHigh,
    monthLow: runLow * 30,
    monthHigh: runHigh * 30,
    apolloCredits: s.run_outreach ? COST.apolloCreditsPerJob * s.daily_count : 0,
  };
}

export const usd = (n: number) => (n >= 10 ? `$${Math.round(n)}` : `$${n.toFixed(2)}`);
