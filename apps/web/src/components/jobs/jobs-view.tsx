"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Bot,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  EyeOff,
  Info,
  Loader2,
  MapPin,
  Radar,
  RotateCcw,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import type { JobMatchStatus } from "@jobpilot/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { LocalDate, LocalTime, useIsClient } from "@/components/ui/local-time";
import { applyJobFilters, DEFAULT_FILTERS, JobFilterBar, type JobFilterState } from "./job-filters";
import { LinkedInSearches } from "./linkedin-searches";
import type { LinkedInSearchView } from "@/lib/actions/linkedin-searches";
import { scoreMoreMatches, setMatchStatus } from "@/lib/actions/jobs";
import { appliedHints, type AppliedHint } from "@/lib/jobs/applied-hints";
import type { QuotaSnapshot } from "@/lib/jobs/quota";
import { cn } from "@/lib/utils";

export interface MatchView {
  job_id: string;
  score: number;
  verdict: string | null;
  reasons: string[];
  gaps: string[];
  status: JobMatchStatus;
  matched_at: string;
  /** when JobPilot first found this job for you (never changes) */
  found_at: string;
  applied_at: string | null;
  /** false = passed your filters, but the AI hasn't read it yet (score is unknown) */
  ai_scored: boolean;
  keyword_score: number;
  /** the agent crew has run for this job (set by the page) */
  agents?: boolean;
  job: {
    id: string;
    source: string;
    title: string;
    company_name: string;
    company_logo: string | null;
    location: string | null;
    country: string | null;
    work_mode: "remote" | "hybrid" | "onsite" | "unknown";
    employment_type: string | null;
    salary_min: number | null;
    salary_max: number | null;
    salary_currency: string | null;
    description: string;
    apply_url: string;
    publisher: string | null;
    posted_at: string | null;
  };
}

type SearchEvent =
  | { type: "step"; step: string; message: string }
  | { type: "source"; source: string; count: number; error?: string }
  | { type: "filter"; fetched: number; unique: number; kept: number; dropped: { reason: string; count: number }[] }
  | { type: "progress"; done: number; total: number }
  | { type: "done"; newMatches: number; scored: number; reused: number; topScore: number | null; unscored?: number }
  | { type: "error"; message: string };

const TABS: { id: string; label: string; statuses: JobMatchStatus[] }[] = [
  // "in_pipeline" = agents worked on it, but you haven't applied yet: it stays a match
  { id: "matches", label: "Matches", statuses: ["new", "in_pipeline"] },
  { id: "saved", label: "Saved", statuses: ["saved"] },
  { id: "applied", label: "Applied", statuses: ["applied"] },
  { id: "hidden", label: "Hidden", statuses: ["hidden"] },
];

function scoreTone(score: number) {
  if (score >= 80) return { ring: "#10b981", text: "text-emerald-600", bg: "bg-emerald-50", label: "Excellent" };
  if (score >= 65) return { ring: "#6366f1", text: "text-brand-600", bg: "bg-brand-50", label: "Good" };
  if (score >= 50) return { ring: "#f59e0b", text: "text-amber-600", bg: "bg-amber-50", label: "Partial" };
  return { ring: "#94a3b8", text: "text-slate-500", bg: "bg-slate-100", label: "Weak" };
}

function ScoreRing({ score, size = 64 }: { score: number; size?: number }) {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(score);
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg className="absolute inset-0 -rotate-90" viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth="6" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone.ring}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - score / 100) }}
          transition={{ duration: 1, ease: "easeOut" }}
        />
      </svg>
      <span className={cn("text-lg font-extrabold", tone.text)}>{score}</span>
    </div>
  );
}

function timeAgo(iso: string | null) {
  if (!iso) return null;
  // calendar days in the user's timezone (found at 11 pm yesterday = "yesterday", not "today")
  const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 30) return `${d} days ago`;
  return `${Math.floor(d / 30)} mo ago`;
}

function formatSalary(j: MatchView["job"]) {
  if (!j.salary_min && !j.salary_max) return null;
  const fmt = (n: number) =>
    j.salary_currency === "INR" ? (n >= 100000 ? `${(n / 100000).toFixed(n % 100000 ? 1 : 0)}L` : n.toLocaleString("en-IN")) : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
  const range = [j.salary_min, j.salary_max].filter(Boolean).map((n) => fmt(n!)).join("–");
  return `${j.salary_currency ?? ""} ${range}`.trim();
}

function CompanyLogo({ job }: { job: MatchView["job"] }) {
  const [broken, setBroken] = useState(false);
  if (job.company_logo && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={job.company_logo} alt="" onError={() => setBroken(true)} className="size-12 shrink-0 rounded-xl border border-line bg-white object-contain p-1" referrerPolicy="no-referrer" />;
  }
  return (
    <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 text-lg font-bold text-white">
      {job.company_name[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

const MODE_LABEL = { remote: "Remote", hybrid: "Hybrid", onsite: "Onsite", unknown: "Work mode n/a" } as const;

function JobCard({
  match,
  hint,
  onStatus,
  onOpen,
  index,
}: {
  match: MatchView;
  hint?: AppliedHint;
  onStatus: (s: JobMatchStatus) => void;
  onOpen: () => void;
  index: number;
}) {
  const j = match.job;
  const salary = formatSalary(j);
  const isClient = useIsClient();
  const posted = isClient ? timeAgo(j.posted_at) : null; // time-relative text only in the browser
  const found = isClient ? timeAgo(match.found_at) : null;
  const tone = scoreTone(match.score);

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 24, rotateX: -8 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      exit={{ opacity: 0, x: -40, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 180, damping: 22, delay: Math.min(index, 10) * 0.04 }}
      whileHover={{ y: -3 }}
      className="group cursor-pointer rounded-3xl border border-line bg-white p-5 shadow-sm transition-shadow hover:shadow-xl hover:shadow-brand-900/5"
      onClick={onOpen}
    >
      <div className="flex gap-4">
        <CompanyLogo job={j} />
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-bold leading-snug group-hover:text-brand-700">{j.title}</h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
            <Building2 className="size-3.5" /> {j.company_name}
          </p>
        </div>
        {match.ai_scored ? (
          <div className="flex flex-col items-center">
            <ScoreRing score={match.score} />
            <span className={cn("mt-1 text-[10px] font-bold tracking-wide uppercase", tone.text)}>{tone.label}</span>
          </div>
        ) : (
          <span
            className="grid size-16 shrink-0 place-items-center rounded-full border-2 border-dashed border-slate-300 text-center text-[10px] leading-tight font-bold text-slate-500"
            title="Passed your filters; the AI hasn't read it yet. Use “Score with AI” above the list."
          >
            NOT
            <br />
            SCORED
          </span>
        )}
      </div>

      {hint && (
        <p
          className={cn(
            "mt-3 flex items-start gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold",
            hint.kind === "role" ? "bg-emerald-50 text-emerald-800" : "bg-sky-50 text-sky-800",
          )}
          title={`You applied to “${hint.title}” at ${hint.company}`}
        >
          <CheckCircle2 className="mt-px size-3.5 shrink-0" />
          <span>
            {hint.kind === "role" ? "Already applied (same role, re-posted)" : `Applied at ${hint.company} before`}
            {hint.appliedAt ? (
              <>
                {" "}
                · <LocalDate iso={hint.appliedAt} />
              </>
            ) : null}
          </span>
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone={j.work_mode === "remote" ? "accent" : j.work_mode === "unknown" ? "slate" : "brand"}>{MODE_LABEL[j.work_mode]}</Badge>
        {j.location && (
          <Badge tone="slate" className="max-w-[14rem] truncate">
            <MapPin className="size-3" /> {j.location}
          </Badge>
        )}
        {salary && (
          <Badge tone="amber">
            <Wallet className="size-3" /> {salary}
          </Badge>
        )}
        {posted && (
          <Badge tone="slate">
            <Clock className="size-3" /> Posted {posted}
          </Badge>
        )}
        {found && (
          <Badge tone={found === "today" ? "brand" : "slate"} className={found === "today" ? "ring-brand-300" : undefined}>
            <Sparkles className="size-3" /> Found {found}
          </Badge>
        )}
      </div>

      {match.verdict && <p className="mt-3 text-sm text-ink/80">{match.verdict}</p>}

      <div className="mt-3 grid gap-1.5">
        {match.reasons.slice(0, 2).map((r) => (
          <p key={r} className="flex items-start gap-2 text-xs text-emerald-800">
            <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-500" strokeWidth={3} /> {r}
          </p>
        ))}
        {match.gaps.slice(0, 1).map((g) => (
          <p key={g} className="flex items-start gap-2 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" /> {g}
          </p>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-2 border-t border-line pt-3" onClick={(e) => e.stopPropagation()}>
        {match.status === "applied" ? (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="size-4" /> Applied {match.applied_at ? <LocalDate iso={match.applied_at} /> : ""}
            </span>
            <Button size="sm" variant="ghost" onClick={() => onStatus("new")} title="Move back to matches">
              <RotateCcw className="size-4" /> Undo
            </Button>
          </>
        ) : match.status === "saved" ? (
          <Button size="sm" variant="secondary" onClick={() => onStatus("new")}>
            <BookmarkCheck className="size-4" /> Saved
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => onStatus("saved")}>
            <Bookmark className="size-4" /> Save
          </Button>
        )}
        {match.status === "applied" ? null : match.status === "hidden" ? (
          <Button size="sm" variant="ghost" onClick={() => onStatus("new")}>
            <RotateCcw className="size-4" /> Restore
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => onStatus("hidden")}>
            <EyeOff className="size-4" /> Hide
          </Button>
        )}
        <a
          href={j.apply_url}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-600 px-3 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700"
        >
          Apply <ExternalLink className="size-3.5" />
        </a>
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
        {match.agents || match.status === "in_pipeline" ? (
          <Link href={`/jobs/${match.job_id}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-700 hover:bg-brand-100">
            <Bot className="size-3" /> Agents ran · open workspace
          </Link>
        ) : (
          <span />
        )}
        <span>via {j.publisher ?? j.source}</span>
      </div>
    </motion.article>
  );
}

function JobDrawer({ match, onClose, onStatus }: { match: MatchView; onClose: () => void; onStatus: (s: JobMatchStatus) => void }) {
  const j = match.job;
  return (
    <>
      <motion.div className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 260, damping: 30 }}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col bg-white shadow-2xl"
      >
        <div className="flex items-start gap-4 border-b border-line p-6">
          <CompanyLogo job={j} />
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold">{j.title}</h2>
            <p className="text-muted">
              {j.company_name}
              {j.location ? ` · ${j.location}` : ""}
            </p>
          </div>
          {match.ai_scored && <ScoreRing score={match.score} size={72} />}
          <button onClick={onClose} className="cursor-pointer rounded-lg p-2 hover:bg-canvas" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          <section className="rounded-2xl bg-canvas p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="size-4 text-brand-500" /> AI match analysis
            </p>
            {!match.ai_scored && (
              <p className="mt-2 text-sm text-muted">This job passed your filters, but the AI hasn&apos;t read it yet. Use “Score with AI” above the job list.</p>
            )}
            {match.verdict && <p className="mt-2 text-sm">{match.verdict}</p>}
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-bold tracking-wide text-emerald-700 uppercase">Why it fits</p>
                {match.reasons.map((r) => (
                  <p key={r} className="mb-1 flex gap-2 text-sm">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> {r}
                  </p>
                ))}
              </div>
              <div>
                <p className="mb-1.5 text-xs font-bold tracking-wide text-amber-700 uppercase">Gaps</p>
                {match.gaps.length ? (
                  match.gaps.map((g) => (
                    <p key={g} className="mb-1 flex gap-2 text-sm">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" /> {g}
                    </p>
                  ))
                ) : (
                  <p className="text-sm text-muted">None found 🎉</p>
                )}
              </div>
            </div>
          </section>

          <section>
            <p className="mb-2 text-sm font-semibold">Job description</p>
            <div className="text-sm leading-relaxed whitespace-pre-line text-ink/80">{j.description || "No description provided."}</div>
          </section>
        </div>

        <div className="flex items-center gap-2 border-t border-line p-4">
          <Button variant="outline" size="sm" onClick={() => onStatus(match.status === "saved" ? "new" : "saved")}>
            {match.status === "saved" ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
            {match.status === "saved" ? "Saved" : "Save"}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onStatus("applied")} disabled={match.status === "applied"}>
            <CheckCircle2 className="size-4" /> {match.status === "applied" ? "Marked applied" : "Mark as applied"}
          </Button>
          <a
            href={j.apply_url}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-semibold hover:bg-canvas"
          >
            Apply <ExternalLink className="size-3.5" />
          </a>
          <Link
            href={`/jobs/${match.job_id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-600 to-violet-600 px-4 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 hover:opacity-95"
          >
            <Bot className="size-4" /> {match.agents || match.status === "in_pipeline" ? "Open workspace" : "Run AI agents"}
          </Link>
        </div>
      </motion.aside>
    </>
  );
}

function SearchPanel({ events, running }: { events: SearchEvent[]; running: boolean }) {
  const sources = events.filter((e): e is Extract<SearchEvent, { type: "source" }> => e.type === "source");
  const filter = events.find((e): e is Extract<SearchEvent, { type: "filter" }> => e.type === "filter");
  const progress = [...events].reverse().find((e): e is Extract<SearchEvent, { type: "progress" }> => e.type === "progress");
  const steps = events.filter((e): e is Extract<SearchEvent, { type: "step" }> => e.type === "step");
  const done = events.find((e): e is Extract<SearchEvent, { type: "done" }> => e.type === "done");
  const error = events.find((e): e is Extract<SearchEvent, { type: "error" }> => e.type === "error");

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden"
    >
      <div className="relative mt-6 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-900 to-violet-950 p-6 text-white shadow-2xl shadow-brand-900/30">
        <div className="bg-grid absolute inset-0 opacity-50" />
        {running && (
          <motion.div
            className="absolute -top-20 -right-10 size-64 rounded-full bg-violet-500/40 blur-3xl"
            animate={{ scale: [1, 1.3, 1], opacity: [0.5, 0.8, 0.5] }}
            transition={{ duration: 3, repeat: Infinity }}
          />
        )}
        <div className="relative grid gap-6 md:grid-cols-[1fr_1.2fr]">
          <ol className="space-y-2.5">
            {steps.map((s, i) => {
              const last = i === steps.length - 1 && running;
              return (
                <motion.li key={s.step} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3 text-sm">
                  {last ? <Loader2 className="size-4 animate-spin text-brand-300" /> : <CheckCircle2 className="size-4 text-emerald-400" />}
                  <span className={last ? "text-white" : "text-brand-100/70"}>{s.message}</span>
                </motion.li>
              );
            })}
            {error && (
              <li className="flex items-start gap-3 text-sm text-rose-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error.message}
              </li>
            )}
            {done && (
              <motion.li initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="flex items-center gap-3 text-sm font-semibold text-emerald-300">
                <Sparkles className="size-4" />
                {done.scored || done.unscored
                  ? `${done.scored} jobs scored by AI${done.topScore != null ? `, best match ${done.topScore}/100` : ""}${done.unscored ? ` · ${done.unscored} more kept for you (not AI-scored yet)` : ""}`
                  : done.reused
                    ? "No new jobs since your last search. Your matches are up to date."
                    : "No jobs passed your filters this time. Try widening your priorities."}
              </motion.li>
            )}
          </ol>

          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {sources.map((s) => (
                <motion.div
                  key={s.source}
                  initial={{ opacity: 0, y: 10, rotateX: -30 }}
                  animate={{ opacity: 1, y: 0, rotateX: 0 }}
                  className="rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur"
                >
                  <p className="truncate text-[11px] text-brand-200/70">{s.source}</p>
                  <p className={cn("text-2xl font-extrabold tabular-nums", s.error ? "text-rose-300" : "")}>{s.error ? "!" : s.count}</p>
                  {s.error && <p className="line-clamp-2 text-[10px] text-rose-200/80">{s.error}</p>}
                </motion.div>
              ))}
            </div>
            {filter && (
              <p className="text-xs text-brand-100/70">
                {filter.fetched} found → {filter.unique} unique → <b className="text-white">{filter.kept} fit your priorities</b>
                {filter.dropped.length > 0 && <> ({filter.dropped.map((d) => `${d.count} ${d.reason}`).join(", ")})</>}
              </p>
            )}
            {progress && progress.total > 0 && (
              <div>
                <div className="mb-1 flex justify-between text-xs text-brand-100/70">
                  <span>AI scoring</span>
                  <span className="tabular-nums">
                    {progress.done}/{progress.total}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-brand-400"
                    animate={{ width: `${(progress.done / progress.total) * 100}%` }}
                    transition={{ type: "spring", stiffness: 80, damping: 20 }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

/** Re-renders every 30s so countdowns stay current (browser-only, avoids hydration mismatch). */
function useNow(intervalMs = 30_000) {
  const isClient = useIsClient();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return isClient ? now : null;
}

function untilText(iso: string | null, now: number | null) {
  if (!iso || now == null) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "now";
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return `${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.round(hours / 24)} days`;
}

function QuotaCard({
  label,
  value,
  sub,
  pct,
  tone = "brand",
  muted,
}: {
  label: string;
  value: string;
  sub?: string | null;
  pct?: number | null;
  tone?: "brand" | "accent" | "amber" | "rose";
  muted?: boolean;
}) {
  const bar = { brand: "from-brand-500 to-violet-500", accent: "from-emerald-400 to-teal-500", amber: "from-amber-400 to-orange-500", rose: "from-rose-500 to-red-500" }[tone];
  return (
    <div className={cn("rounded-2xl border border-line bg-white p-3.5 shadow-sm", muted && "opacity-70")}>
      <p className="truncate text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</p>
      <p className="mt-1 text-lg font-extrabold tabular-nums">{value}</p>
      {pct != null && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <motion.div
            className={cn("h-full rounded-full bg-gradient-to-r", bar)}
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
            transition={{ type: "spring", stiffness: 70, damping: 18 }}
          />
        </div>
      )}
      {sub && <p className="mt-1.5 text-xs text-muted">{sub}</p>}
    </div>
  );
}

function QuotaBar({
  quota,
  cost,
  now,
  wantsRemote,
  nextRoles,
}: {
  quota: QuotaSnapshot;
  cost: { remotive: number; adzuna: number; jsearch: number };
  now: number | null;
  wantsRemote: boolean;
  nextRoles: string[];
}) {
  const u = quota.user;
  const js = quota.jsearch;
  const userTone = u.remaining === 0 ? "rose" : u.remaining <= 2 ? "amber" : "accent";

  const jsValue = !js.configured ? "Not set up" : js.exhausted ? "0 left" : js.remaining != null ? `${js.remaining} / ${js.limit ?? "?"}` : `~${js.limit ?? 200} / month`;
  const jsPct = js.configured && js.remaining != null && js.limit ? (js.remaining / js.limit) * 100 : null;
  const jsTone = js.exhausted ? "rose" : jsPct != null && jsPct < 20 ? "amber" : "brand";
  const jsSub = !js.configured
    ? "Add the free JSearch key to search LinkedIn & Indeed"
    : js.resetAt
      ? `left this month · resets in ${untilText(js.resetAt, now) ?? "…"}`
      : "exact count appears after your first search";

  const costParts = [
    cost.jsearch ? `${cost.jsearch} JSearch` : null,
    cost.adzuna ? `${cost.adzuna} Adzuna` : null,
    cost.remotive ? `${cost.remotive} free remote-board` : null,
  ].filter(Boolean);

  return (
    <div className="mt-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <QuotaCard
          label="Your searches this hour"
          value={`${u.remaining} / ${u.limit} left`}
          pct={(u.remaining / u.limit) * 100}
          tone={userTone}
          sub={u.remaining === 0 ? `Next one frees up in ${untilText(u.nextFreeAt, now) ?? "…"}` : "Fair-use limit per user"}
        />
        <QuotaCard label="LinkedIn · Indeed · Naukri" value={jsValue} pct={jsPct} tone={jsTone} sub={jsSub} muted={!js.configured} />
        <QuotaCard
          label="Adzuna (India & more)"
          value={quota.adzuna.configured ? `${quota.adzuna.usedToday} calls today` : "Not set up"}
          sub={quota.adzuna.configured ? "Free developer plan" : "Add the free Adzuna key for India roles"}
          muted={!quota.adzuna.configured}
        />
        <QuotaCard
          label="Remote job boards"
          value={wantsRemote ? "Unlimited" : "Not used"}
          sub={wantsRemote ? "Remotive · Himalayas · Jobicy · RemoteOK (cached 6h)" : "Remote isn't in your priorities"}
          muted={!wantsRemote}
        />
      </div>
      {costParts.length > 0 && (
        <p className="mt-2.5 flex items-center gap-1.5 text-xs text-muted">
          <Info className="size-3.5 shrink-0" /> This search will use: {costParts.join(" + ")} request{cost.jsearch + cost.adzuna + cost.remotive === 1 ? "" : "s"}.
          {js.configured && " JSearch's monthly quota is shared by all JobPilot users."}
        </p>
      )}
      {nextRoles.length > 0 && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
          <RotateCcw className="size-3.5 shrink-0" /> Next search covers: <b className="font-semibold text-ink/80">{nextRoles.join(", ")}</b>. Your roles
          rotate each search, so all of them get covered.
        </p>
      )}
    </div>
  );
}

export function JobsView({
  initialMatches,
  lastSearchAt,
  roles,
  workModes,
  locations,
  extraSources,
  quota,
  searchCost,
  nextRoles,
  linkedinSearches,
}: {
  linkedinSearches: LinkedInSearchView[];
  initialMatches: MatchView[];
  lastSearchAt: string | null;
  roles: string[];
  workModes: string[];
  locations: string[];
  extraSources: { adzuna: boolean; jsearch: boolean };
  quota: QuotaSnapshot;
  searchCost: { remotive: number; adzuna: number; jsearch: number };
  nextRoles: string[];
}) {
  const now = useNow();
  // limit reached until the oldest search in the hour window expires
  const limitReached = quota.user.remaining <= 0 && (!quota.user.nextFreeAt || now == null || new Date(quota.user.nextFreeAt).getTime() > now);
  const router = useRouter();
  const [matches, setMatches] = useState(initialMatches);
  const [tab, setTab] = useState("matches");
  const [filters, setFilters] = useState<JobFilterState>(DEFAULT_FILTERS);
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<SearchEvent[]>([]);
  const [open, setOpen] = useState<MatchView | null>(null);

  // keep local list in sync after router.refresh()
  const [prevInitial, setPrevInitial] = useState(initialMatches);
  if (prevInitial !== initialMatches) {
    setPrevInitial(initialMatches);
    setMatches(initialMatches);
  }

  const counts = useMemo(
    () => Object.fromEntries(TABS.map((t) => [t.id, matches.filter((m) => t.statuses.includes(m.status)).length])),
    [matches],
  );
  // matches in the current tab, then the filter bar narrows them down
  const tabBase = useMemo(() => {
    const t = TABS.find((x) => x.id === tab)!;
    return matches.filter((m) => t.statuses.includes(m.status));
  }, [matches, tab]);
  // re-posts of roles/companies you already applied to (recomputed instantly when you mark one applied)
  const hints = useMemo(() => appliedHints(matches), [matches]);
  const [hideSeen, setHideSeen] = useState(false);
  const seenInTab = tabBase.filter((m) => hints.has(m.job_id)).length;
  const unscoredInTab = tab === "matches" || tab === "saved" ? tabBase.filter((m) => !m.ai_scored).length : 0;
  const [scoring, setScoring] = useState(false);
  const [scoreMsg, setScoreMsg] = useState<string | null>(null);

  async function scoreMore() {
    setScoring(true);
    setScoreMsg(null);
    const res = await scoreMoreMatches();
    setScoring(false);
    if (!res.ok) return setScoreMsg(res.error);
    setScoreMsg(res.data?.scored ? `Done: ${res.data.scored} jobs scored. ${res.data.remaining ? `${res.data.remaining} still to go.` : "All caught up."}` : "Nothing left to score.");
    router.refresh();
  }
  const visible = useMemo(
    () => applyJobFilters(hideSeen ? tabBase.filter((m) => !hints.has(m.job_id)) : tabBase, filters),
    [tabBase, filters, hideSeen, hints],
  );

  async function runSearch() {
    setRunning(true);
    setEvents([]);
    try {
      const res = await fetch("/api/jobs/search", { method: "POST" });
      if (!res.ok || !res.body) throw new Error(res.status === 401 ? "Please log in again." : `Search failed (${res.status})`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as SearchEvent;
          setEvents((e) => [...e, event]);
        }
      }
    } catch (err) {
      setEvents((e) => [...e, { type: "error", message: err instanceof Error ? err.message : "Search failed" }]);
    } finally {
      setRunning(false);
      setTab("matches");
      router.refresh();
    }
  }

  async function changeStatus(jobId: string, status: JobMatchStatus) {
    const before = matches;
    // mirror the database trigger, so the "Applied on" date shows immediately
    const applied_at = status === "applied" ? new Date().toISOString() : null;
    setMatches((ms) => ms.map((m) => (m.job_id === jobId ? { ...m, status, applied_at } : m)));
    setOpen((o) => (o && o.job_id === jobId ? { ...o, status, applied_at } : o));
    const res = await setMatchStatus(jobId, status);
    if (!res.ok) setMatches(before);
  }

  const onlyRemotive = !extraSources.adzuna && !extraSources.jsearch;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Your job matches</h1>
          <p className="mt-1 text-muted">
            {roles.length ? roles.join(" · ") : "Add target roles in your profile"}
            {workModes.length > 0 && <> · {workModes.join(" > ")}</>}
            {locations.length > 0 && <> · {locations.slice(0, 3).join(", ")}</>}
          </p>
          {lastSearchAt && (
            <p className="mt-1 text-xs text-slate-400">
              Last search: <LocalTime iso={lastSearchAt} />
            </p>
          )}
        </div>
        <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
          <Button
            size="lg"
            onClick={runSearch}
            loading={running}
            disabled={limitReached}
            title={limitReached ? "Hourly search limit reached" : undefined}
            className="bg-gradient-to-r from-brand-600 to-violet-600"
          >
            {!running && <Radar className="size-5" />}{" "}
            {running ? "Searching…" : limitReached ? `Available in ${untilText(quota.user.nextFreeAt, now) ?? "…"}` : "Find new matches"}
          </Button>
        </motion.div>
      </div>

      <QuotaBar quota={quota} cost={searchCost} now={now} wantsRemote={workModes.includes("remote")} nextRoles={nextRoles} />
      {extraSources.jsearch && <LinkedInSearches initial={linkedinSearches} />}

      {onlyRemotive && (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-sm text-brand-900">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            Only <b>remote job boards</b> are active right now. Add your free <b>Adzuna</b> and <b>JSearch</b> keys to also search India-based roles and
            LinkedIn, Indeed &amp; Naukri listings.
          </p>
        </div>
      )}

      <AnimatePresence>{events.length > 0 && <SearchPanel events={events} running={running} />}</AnimatePresence>

      {/* tabs + filter */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl border border-line bg-white p-1 shadow-sm">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn("relative cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold transition-colors", tab === t.id ? "text-white" : "text-muted hover:text-ink")}
            >
              {tab === t.id && <motion.span layoutId="jobs-tab" className="absolute inset-0 rounded-xl bg-brand-600" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              <span className="relative">
                {t.label} <span className="opacity-70">{counts[t.id]}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {tabBase.length > 0 && <JobFilterBar base={tabBase} filters={filters} onChange={setFilters} shown={visible.length} />}
      {unscoredInTab > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-sm text-brand-900">
          <p className="flex items-start gap-2">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              <b>{unscoredInTab}</b> more {unscoredInTab === 1 ? "job" : "jobs"} passed your filters but the AI hasn&apos;t read {unscoredInTab === 1 ? "it" : "them"} yet
              (shown at the end as <b>Not scored</b>). Each search scores the best ones automatically
              {scoreMsg ? <span className="mt-1 block font-semibold">{scoreMsg}</span> : "."}
            </span>
          </p>
          <Button size="sm" onClick={scoreMore} loading={scoring}>
            <Sparkles className="size-4" /> {scoring ? "AI is reading…" : `Score next ${Math.min(24, unscoredInTab)} with AI`}
          </Button>
        </div>
      )}
      {seenInTab > 0 && (
        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-sm">
          <input type="checkbox" checked={hideSeen} onChange={(e) => setHideSeen(e.target.checked)} className="size-4 accent-brand-600" />
          Hide jobs at companies I already applied to <span className="text-muted">({seenInTab})</span>
        </label>
      )}

      {visible.length ? (
        <motion.div layout className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3" style={{ perspective: 1200 }}>
          <AnimatePresence mode="popLayout">
            {visible.map((m, i) => (
              <JobCard key={m.job_id} match={m} hint={hints.get(m.job_id)} index={i} onOpen={() => setOpen(m)} onStatus={(s) => changeStatus(m.job_id, s)} />
            ))}
          </AnimatePresence>
        </motion.div>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-16 text-center">
          <motion.div
            className="mx-auto grid size-24 place-items-center rounded-[2rem] bg-gradient-to-br from-brand-500 to-violet-600 shadow-2xl shadow-brand-600/30"
            animate={{ rotateY: [0, 20, 0, -20, 0], y: [0, -8, 0] }}
            transition={{ duration: 6, repeat: Infinity }}
            style={{ transformPerspective: 600 }}
          >
            <Briefcase className="size-10 text-white" />
          </motion.div>
          <p className="mt-6 text-lg font-bold">{tab === "matches" ? "No matches yet" : `Nothing in ${TABS.find((t) => t.id === tab)?.label} yet`}</p>
          <p className="mt-1 text-sm text-muted">
            {tab === "matches" ? "Hit “Find new matches” and JobPilot will search, filter and score jobs for you." : "Use Save / Hide on a match to move it here."}
          </p>
        </motion.div>
      )}

      <AnimatePresence>{open && <JobDrawer match={open} onClose={() => setOpen(null)} onStatus={(s) => changeStatus(open.job_id, s)} />}</AnimatePresence>
    </div>
  );
}
