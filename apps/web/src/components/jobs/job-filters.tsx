"use client";

import { motion } from "motion/react";
import { ArrowDownWideNarrow, Building, Globe2, Home, Laptop, Search, Sparkles, X } from "lucide-react";
import { Select } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { MatchView } from "./jobs-view";

/**
 * Client-side filters for the job list: work mode, country/region, source, minimum score,
 * free-text search and sort. Options and counts are built from the user's own matches.
 */

export type ModeFilter = "all" | "remote" | "hybrid" | "onsite" | "unknown";
export interface JobFilterState {
  mode: ModeFilter;
  country: string; // "all" or a label from countryOf()
  source: string; // "all" or a publisher label
  minScore: number;
  query: string;
  sort: "score" | "newest" | "found";
}

export const DEFAULT_FILTERS: JobFilterState = { mode: "all", country: "all", source: "all", minScore: 0, query: "", sort: "score" };

const COUNTRY_NAMES: Record<string, string> = {
  in: "India", us: "United States", gb: "United Kingdom", ca: "Canada", au: "Australia", sg: "Singapore",
  de: "Germany", fr: "France", nl: "Netherlands", ae: "UAE", ie: "Ireland", es: "Spain", pl: "Poland",
};

/** Text clues → country/region label, checked in order (specific countries before regions). */
const CLUES: [RegExp, string][] = [
  [/\bindia\b|indore|bengaluru|bangalore|mumbai|pune|hyderabad|delhi|noida|gurgaon|gurugram|chennai|kolkata|ahmedabad|jaipur|madhya pradesh|maharashtra|karnataka/, "India"],
  [/\b(usa|united states|u\.s\.|us only)\b|new york|san francisco|california|texas/, "United States"],
  [/\b(uk|united kingdom|london|england)\b/, "United Kingdom"],
  [/\bcanada\b|toronto|vancouver/, "Canada"],
  [/\bgermany\b|berlin|munich/, "Germany"],
  [/\baustralia\b|sydney|melbourne/, "Australia"],
  [/\bsingapore\b/, "Singapore"],
  [/\b(uae|dubai|abu dhabi)\b/, "UAE"],
  [/\b(apac|asia)\b/, "APAC / Asia"],
  [/\b(europe|emea|eu)\b/, "Europe / EMEA"],
  [/\b(latam|latin america|americas)\b/, "Americas"],
  [/\b(worldwide|anywhere|global)\b/, "Worldwide"],
];

export function countryOf(job: MatchView["job"]): string {
  if (job.country && COUNTRY_NAMES[job.country.toLowerCase()]) return COUNTRY_NAMES[job.country.toLowerCase()];
  const t = (job.location ?? "").toLowerCase();
  for (const [re, label] of CLUES) if (re.test(t)) return label;
  return t.trim() ? "Other" : "Not specified";
}

export function sourceOf(job: MatchView["job"]): string {
  return job.publisher || job.source;
}

export function applyJobFilters(list: MatchView[], f: JobFilterState, skip?: keyof JobFilterState): MatchView[] {
  const q = f.query.trim().toLowerCase();
  const out = list.filter((m) => {
    if (skip !== "mode" && f.mode !== "all" && m.job.work_mode !== f.mode) return false;
    if (skip !== "country" && f.country !== "all" && countryOf(m.job) !== f.country) return false;
    if (skip !== "source" && f.source !== "all" && sourceOf(m.job) !== f.source) return false;
    if (f.minScore > 0 && (!m.ai_scored || m.score < f.minScore)) return false;
    if (q && !`${m.job.title} ${m.job.company_name} ${m.job.location ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const day = (iso: string) => new Date(iso).setHours(0, 0, 0, 0); // calendar day in the user's own timezone
  return f.sort === "newest"
    ? out.sort((a, b) => new Date(b.job.posted_at ?? 0).getTime() - new Date(a.job.posted_at ?? 0).getTime())
    : f.sort === "found"
      ? // newest finds first; within the same day, best match first
        out.sort((a, b) => day(b.found_at) - day(a.found_at) || Number(b.ai_scored) - Number(a.ai_scored) || b.score - a.score)
      : // AI-scored first (best score first), then the not-yet-scored ones by keyword fit
      out.sort((a, b) => Number(b.ai_scored) - Number(a.ai_scored) || b.score - a.score || b.keyword_score - a.keyword_score);
}

function countBy(list: MatchView[], key: (m: MatchView) => string) {
  const map = new Map<string, number>();
  for (const m of list) map.set(key(m), (map.get(key(m)) ?? 0) + 1);
  return [...map].sort((a, b) => b[1] - a[1]);
}

const MODES: { id: ModeFilter; label: string; icon: typeof Home }[] = [
  { id: "all", label: "All modes", icon: Sparkles },
  { id: "remote", label: "Remote", icon: Laptop },
  { id: "hybrid", label: "Hybrid", icon: Home },
  { id: "onsite", label: "Onsite", icon: Building },
  { id: "unknown", label: "Not specified", icon: Globe2 },
];

export function JobFilterBar({
  base,
  filters,
  onChange,
  shown,
}: {
  /** matches in the current tab (before these filters) */
  base: MatchView[];
  filters: JobFilterState;
  onChange: (f: JobFilterState) => void;
  shown: number;
}) {
  const set = <K extends keyof JobFilterState>(k: K, v: JobFilterState[K]) => onChange({ ...filters, [k]: v });
  // each filter's counts respect the OTHER active filters (so numbers always add up)
  const modeCounts = Object.fromEntries(countBy(applyJobFilters(base, filters, "mode"), (m) => m.job.work_mode));
  const modeBase = applyJobFilters(base, filters, "mode").length;
  const countries = countBy(applyJobFilters(base, filters, "country"), (m) => countryOf(m.job));
  const sources = countBy(applyJobFilters(base, filters, "source"), (m) => sourceOf(m.job));
  const active = JSON.stringify({ ...filters, sort: "score" }) !== JSON.stringify({ ...DEFAULT_FILTERS, sort: "score" });

  return (
    <div className="mt-5 rounded-3xl border border-line bg-white/80 p-4 shadow-sm backdrop-blur">
      {/* work mode chips */}
      <div className="flex flex-wrap gap-2">
        {MODES.map((m) => {
          const n = m.id === "all" ? modeBase : (modeCounts[m.id] ?? 0);
          const on = filters.mode === m.id;
          return (
            <motion.button
              key={m.id}
              whileTap={{ scale: 0.95 }}
              onClick={() => set("mode", m.id)}
              disabled={n === 0 && !on && m.id !== "all"}
              className={cn(
                "relative inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                on ? "border-transparent text-white" : "border-line bg-white text-muted hover:border-brand-300 hover:text-ink",
              )}
            >
              {on && <motion.span layoutId="mode-chip" className="absolute inset-0 rounded-full bg-brand-600" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
              <m.icon className="relative size-4" />
              <span className="relative">{m.label}</span>
              <span className={cn("relative rounded-full px-1.5 text-xs tabular-nums", on ? "bg-white/20" : "bg-slate-100")}>{n}</span>
            </motion.button>
          );
        })}
      </div>

      {/* selects + search */}
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_0.8fr_0.8fr_1.3fr]">
        <Select aria-label="Country or region" value={filters.country} onChange={(e) => set("country", e.target.value)}>
          <option value="all">🌍 All countries / regions</option>
          {countries.map(([c, n]) => (
            <option key={c} value={c}>
              {c} ({n})
            </option>
          ))}
        </Select>
        <Select aria-label="Source" value={filters.source} onChange={(e) => set("source", e.target.value)}>
          <option value="all">🔗 All sources</option>
          {sources.map(([s, n]) => (
            <option key={s} value={s}>
              {s} ({n})
            </option>
          ))}
        </Select>
        <Select aria-label="Minimum score" value={String(filters.minScore)} onChange={(e) => set("minScore", Number(e.target.value))}>
          <option value="0">Any score</option>
          <option value="50">50+ partial</option>
          <option value="65">65+ good</option>
          <option value="80">80+ excellent</option>
        </Select>
        <Select aria-label="Sort" value={filters.sort} onChange={(e) => set("sort", e.target.value as JobFilterState["sort"])}>
          <option value="score">Best match first</option>
          <option value="found">Recently found first</option>
          <option value="newest">Newest posted first</option>
        </Select>
        <div className="relative">
          <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
          <input
            value={filters.query}
            onChange={(e) => set("query", e.target.value)}
            placeholder="Search title, company, city…"
            className="h-11 w-full rounded-xl border border-line bg-white pr-3 pl-10 text-sm outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
          />
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <ArrowDownWideNarrow className="size-3.5" /> Showing <b className="text-ink">{shown}</b> of {base.length}
        </span>
        {active && (
          <button onClick={() => onChange({ ...DEFAULT_FILTERS, sort: filters.sort })} className="flex cursor-pointer items-center gap-1 font-semibold text-brand-600 hover:underline">
            <X className="size-3.5" /> Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
