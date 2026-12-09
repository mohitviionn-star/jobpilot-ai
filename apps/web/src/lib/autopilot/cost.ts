import type { AutopilotSettings } from "@jobpilot/shared";

/**
 * Rough Claude API cost of one Autopilot run, from the user's own settings.
 * Numbers are estimates measured from real runs (Dec 2026 prices: Opus 5.5 $4/$20, Sonnet 5.5 $2/$10,
 * Haiku 5.5 $0.10/$0.50 per million tokens, web search $0.01). Update here if prices or steps change.
 * Economy = Haiku for every step: tokens cost ~40x less, but web searches still cost $0.01 each
 * (research 2-5 + finding people up to 4 per job), so they are most of the Economy cost.
 */
export const COST = {
  best: {
    research: { full: 0.5, light: 0.13, off: 0 },
    tailor: 0.15, // tailored resume (+ PDF, which is free)
    outreach: 0.35, // finding people ~$0.17 + 3 emails ~$0.18
    scoring: { search: 0.22, backlog: 0.23 }, // per run: scoring new matches; extra batch only on short days
  },
  economy: {
    research: { full: 0.08, light: 0.03, off: 0 },
    tailor: 0.01,
    outreach: 0.05, // mostly web search fees for finding people
    scoring: { search: 0.01, backlog: 0.01 },
  },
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

export function estimateRunCost(s: Pick<AutopilotSettings, "daily_count" | "research_depth" | "run_outreach" | "run_search" | "ai_quality">): CostEstimate {
  const c = COST[s.ai_quality];
  const parts = [
    { label: "research", amount: c.research[s.research_depth] },
    { label: "resume", amount: c.tailor },
    ...(s.run_outreach ? [{ label: "people + emails", amount: c.outreach }] : []),
  ].filter((p) => p.amount > 0);
  const perJob = parts.reduce((n, p) => n + p.amount, 0);
  const jobs = perJob * s.daily_count;
  // scoring: new matches only when searching; the backlog batch runs only on days short of good matches
  const runLow = jobs + (s.run_search ? c.scoring.search : 0);
  const runHigh = jobs + (s.run_search ? c.scoring.search : 0) + c.scoring.backlog;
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
