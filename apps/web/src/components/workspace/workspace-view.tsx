"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Lightbulb,
  Loader2,
  Newspaper,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Wand2,
  XCircle,
} from "lucide-react";
import type { CompanyBrief, Resume } from "@jobpilot/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { LocalDate } from "@/components/ui/local-time";
import { setMatchStatus } from "@/lib/actions/jobs";
import { getPipeline, getTailoredPdfUrl, startPipeline, type PipelineView } from "@/lib/actions/pipeline";
import { cn } from "@/lib/utils";
import { OutreachPanel } from "./outreach-panel";

interface VariantView {
  resume: Resume;
  changeLog: string[];
  keywords: { keyword: string; before: boolean; after: boolean }[];
  atsBefore: number;
  atsAfter: number;
  hasPdf: boolean;
  updatedAt: string;
}

const STEPS = [
  { id: "research", label: "Researching the company", icon: Search, hint: "web search + company site" },
  { id: "tailor", label: "Tailoring your resume", icon: Wand2, hint: "honest rewrite for this job" },
  { id: "pdf", label: "Building the PDF", icon: FileText, hint: "ATS-friendly layout" },
] as const;

function AgentStepper({ pipeline }: { pipeline: PipelineView | null }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3" style={{ perspective: 1000 }}>
      {STEPS.map((s, i) => {
        const st = pipeline?.steps?.[s.id]?.status ?? "pending";
        const running = st === "running" || (pipeline?.status === "queued" && i === 0);
        const done = st === "done";
        const failed = st === "failed";
        return (
          <motion.div
            key={s.id}
            initial={{ opacity: 0, rotateX: -20, y: 10 }}
            animate={{ opacity: 1, rotateX: 0, y: 0 }}
            transition={{ delay: i * 0.08 }}
            className={cn(
              "relative overflow-hidden rounded-2xl border p-4 transition-colors",
              done ? "border-emerald-200 bg-emerald-50" : failed ? "border-rose-200 bg-rose-50" : running ? "border-brand-300 bg-brand-50" : "border-line bg-white",
            )}
          >
            {running && (
              <motion.div
                className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-transparent via-brand-500 to-transparent"
                animate={{ x: ["-100%", "100%"] }}
                transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
              />
            )}
            <div className="flex items-center gap-3">
              <span className={cn("grid size-10 place-items-center rounded-xl", done ? "bg-emerald-500 text-white" : failed ? "bg-rose-500 text-white" : running ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-400")}>
                {done ? <Check className="size-5" strokeWidth={3} /> : failed ? <XCircle className="size-5" /> : running ? <Loader2 className="size-5 animate-spin" /> : <s.icon className="size-5" />}
              </span>
              <div>
                <p className="text-sm font-bold">{s.label}</p>
                <p className="text-xs text-muted">
                  {failed ? pipeline?.steps?.[s.id]?.error : done ? "Done" : st === "skipped"
                      ? pipeline?.steps?.[s.id]?.error
                        ? "Research failed, so the resume and emails used the job post only. Run again to retry."
                        : "Skipped (research is Off in Autopilot settings)" : running ? "Working…" : s.hint}
                </p>
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

function BriefView({ brief }: { brief: CompanyBrief }) {
  const card = "rounded-2xl border border-line bg-white p-5 shadow-sm";
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className={cn(card, "lg:col-span-2")}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-bold">{brief.company_name}</p>
            <p className="mt-1 text-sm text-ink/80">{brief.one_liner}</p>
          </div>
          <Badge tone={brief.confidence === "high" ? "accent" : brief.confidence === "medium" ? "brand" : "amber"}>{brief.confidence} confidence</Badge>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5 text-xs text-muted">
          {[brief.industry, brief.size_and_stage, brief.headquarters].filter(Boolean).map((x) => (
            <span key={x} className="rounded-lg bg-canvas px-2 py-1">
              {x}
            </span>
          ))}
          {brief.website && (
            <a href={brief.website.startsWith("http") ? brief.website : `https://${brief.website}`} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-canvas px-2 py-1 text-brand-600 hover:underline">
              {brief.website}
            </a>
          )}
        </div>
        {brief.products.length > 0 && (
          <>
            <p className="mt-4 text-xs font-bold tracking-wide text-muted uppercase">Products</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
              {brief.products.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-4 text-xs font-bold tracking-wide text-muted uppercase">What this role likely works on</p>
        <p className="mt-1 text-sm">{brief.role_context}</p>
      </div>

      <div className={cn(card, "border-brand-200 bg-gradient-to-br from-brand-50 to-violet-50")}>
        <p className="flex items-center gap-2 text-sm font-bold text-brand-800">
          <Lightbulb className="size-4" /> Your talking points
        </p>
        <ul className="mt-3 space-y-2.5">
          {brief.talking_points.map((t, i) => (
            <motion.li key={i} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex gap-2 text-sm">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-brand-500" /> {t}
            </motion.li>
          ))}
        </ul>
      </div>

      <div className={card}>
        <p className="flex items-center gap-2 text-sm font-bold">
          <Newspaper className="size-4 text-brand-500" /> Recent news
        </p>
        {brief.recent_news.length ? (
          <ul className="mt-3 space-y-3">
            {brief.recent_news.map((n, i) => (
              <li key={i} className="text-sm">
                <p className="font-semibold">{n.headline}</p>
                <p className="text-xs text-muted">
                  {n.date ?? "date unknown"} · {n.why_it_matters}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">Nothing recent found.</p>
        )}
      </div>

      <div className={card}>
        <p className="text-sm font-bold">Tech stack</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {brief.tech_stack.length ? (
            brief.tech_stack.map((t) => (
              <span key={t} className="rounded-lg bg-brand-50 px-2 py-1 text-xs font-medium text-brand-700">
                {t}
              </span>
            ))
          ) : (
            <p className="text-sm text-muted">Not found.</p>
          )}
        </div>
        {brief.culture_and_values.length > 0 && (
          <>
            <p className="mt-4 text-sm font-bold">Culture</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
              {brief.culture_and_values.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className={card}>
        {brief.red_flags.length > 0 && (
          <>
            <p className="flex items-center gap-2 text-sm font-bold text-amber-800">
              <AlertTriangle className="size-4" /> Worth checking
            </p>
            <ul className="mt-2 space-y-1.5">
              {brief.red_flags.map((r) => (
                <li key={r} className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {r}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className={cn("text-sm font-bold", brief.red_flags.length > 0 && "mt-4")}>Sources</p>
        <ul className="mt-2 space-y-1">
          {brief.sources.map((s) => (
            <li key={s.url} className="truncate text-xs">
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline">
                {s.title || s.url}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Meter({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="font-bold tabular-nums">{value}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
        <motion.div className={cn("h-full rounded-full", tone)} initial={{ width: 0 }} animate={{ width: `${value}%` }} transition={{ duration: 1, ease: "easeOut" }} />
      </div>
    </div>
  );
}

function TailoredView({ variant, master }: { variant: VariantView; master: Resume | null }) {
  const v = variant.resume;
  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
          <p className="text-sm font-bold">ATS keyword coverage</p>
          <div className="mt-4 space-y-3">
            <Meter label="Your master resume" value={variant.atsBefore} tone="bg-slate-400" />
            <Meter label="Tailored for this job" value={variant.atsAfter} tone="bg-gradient-to-r from-emerald-400 to-brand-500" />
          </div>
          <p className="mt-3 text-xs text-muted">Missing keywords are skills the job wants that your resume doesn&apos;t show. JobPilot never invents them.</p>
        </div>
        <div className="rounded-2xl border border-line bg-white p-5 shadow-sm lg:col-span-2">
          <p className="text-sm font-bold">Job keywords</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {variant.keywords.map((k) => (
              <span
                key={k.keyword}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium",
                  k.after ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500",
                )}
                title={k.after ? (k.before ? "Already on your resume" : "Now surfaced by tailoring") : "Not on your resume"}
              >
                {k.after ? <Check className="size-3" strokeWidth={3} /> : null}
                {k.keyword}
                {k.after && !k.before && <Sparkles className="size-3" />}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
        <p className="text-sm font-bold">What changed and why</p>
        <ul className="mt-3 space-y-2">
          {variant.changeLog.map((c, i) => (
            <li key={i} className={cn("flex gap-2 text-sm", c.startsWith("Guard:") && "text-amber-800")}>
              {c.startsWith("Guard:") ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />}
              {c}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {[
          { label: "Original (master resume)", r: master, tone: "border-line bg-white" },
          { label: "Tailored for this job", r: v, tone: "border-brand-200 bg-brand-50/40" },
        ].map(({ label, r, tone }) =>
          r ? (
            <div key={label} className={cn("rounded-2xl border p-5", tone)}>
              <p className="text-xs font-bold tracking-wide text-muted uppercase">{label}</p>
              <p className="mt-2 font-semibold">{r.headline}</p>
              <p className="mt-1 text-sm text-ink/80">{r.summary}</p>
              <p className="mt-3 text-xs text-muted">Skills: {r.skills.slice(0, 10).join(", ")}</p>
              {r.experience.map((e, i) => (
                <div key={i} className="mt-3">
                  <p className="text-sm font-semibold">
                    {e.title} · {e.company}
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                    {e.bullets.map((b, j) => (
                      <li key={j}>{b}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

function PdfView({ jobId, version }: { jobId: string; version: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    getTailoredPdfUrl(jobId).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data) setUrl(res.data.url);
      else setError(res.ok ? "Not ready" : res.error);
    });
    return () => {
      cancelled = true;
    };
  }, [jobId, version]);

  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!url)
    return (
      <p className="flex items-center gap-2 text-sm text-muted">
        <Loader2 className="size-4 animate-spin" /> Preparing a secure link…
      </p>
    );
  return (
    <div className="space-y-3">
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700">
        <Download className="size-4" /> Download PDF
      </a>
      <iframe src={url} title="Tailored resume" className="h-[80vh] w-full rounded-2xl border border-line bg-white" />
      <p className="text-xs text-muted">This link is private and expires in 10 minutes. Reopen the tab to get a fresh one.</p>
    </div>
  );
}

const TABS = [
  { id: "brief", label: "Company brief", icon: Building2 },
  { id: "resume", label: "Tailored resume", icon: Wand2 },
  { id: "pdf", label: "PDF", icon: FileText },
  { id: "outreach", label: "Outreach", icon: Send },
] as const;

export function WorkspaceView({
  jobId,
  job,
  match,
  pipeline: initialPipeline,
  brief,
  briefMeta,
  variant,
  master,
}: {
  jobId: string;
  job: { id: string; title: string; company_name: string; company_logo: string | null; location: string | null; work_mode: string; apply_url: string; publisher: string | null };
  match: { score: number; verdict: string | null; reasons: string[]; gaps: string[]; status: string; applied_at: string | null; ai_scored: boolean };
  pipeline: PipelineView | null;
  brief: CompanyBrief | null;
  /** which research depth made the brief, and whether it was reused from another job at the same company */
  briefMeta?: { depth: "full" | "light"; reusedFrom: string | null } | null;
  variant: VariantView | null;
  master: Resume | null;
}) {
  const router = useRouter();
  const [pipeline, setPipeline] = useState(initialPipeline);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>(variant ? "resume" : "brief");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appliedAt, setAppliedAt] = useState<string | null>(match.status === "applied" ? (match.applied_at ?? new Date().toISOString()) : null);
  const [savingApplied, setSavingApplied] = useState(false);

  async function toggleApplied() {
    const next = !appliedAt;
    setSavingApplied(true);
    // same as the Jobs list: undo puts it back in your matches (the DB trigger sets/clears applied_at)
    const res = await setMatchStatus(jobId, next ? "applied" : "new");
    setSavingApplied(false);
    if (!res.ok) return setError(res.error);
    setAppliedAt(next ? new Date().toISOString() : null);
    router.refresh();
  }

  const active = pipeline?.status === "queued" || pipeline?.status === "running";

  // Poll while the agents are working, then refresh the page data once they finish
  const poll = useCallback(async () => {
    const p = await getPipeline(jobId);
    setPipeline(p);
    if (p && (p.status === "done" || p.status === "failed")) router.refresh();
  }, [jobId, router]);

  useEffect(() => {
    if (!active) return;
    const t = setInterval(poll, 2500);
    return () => clearInterval(t);
  }, [active, poll]);

  async function start(force = false) {
    setStarting(true);
    setError(null);
    const res = await startPipeline(jobId, { force });
    setStarting(false);
    if (!res.ok) return setError(res.error);
    setPipeline({ status: "queued", steps: {}, current_step: null, error: null, updated_at: new Date().toISOString() });
  }

  return (
    <div className="space-y-6">
      <Link href="/jobs" className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink">
        <ArrowLeft className="size-4" /> Back to matches
      </Link>

      {/* header */}
      <div className="flex flex-wrap items-start gap-4 rounded-3xl border border-line bg-white p-6 shadow-sm">
        {job.company_logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={job.company_logo} alt="" className="size-14 rounded-2xl border border-line object-contain p-1" referrerPolicy="no-referrer" />
        ) : (
          <span className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 text-xl font-bold text-white">{job.company_name[0]}</span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold tracking-tight">{job.title}</h1>
          <p className="text-muted">
            {job.company_name}
            {job.location ? ` · ${job.location.length > 60 ? `${job.location.slice(0, 60)}…` : job.location}` : ""} · via {job.publisher}
          </p>
          {match.verdict && <p className="mt-2 text-sm">{match.verdict}</p>}
        </div>
        <div className="flex flex-col items-end gap-2">
          {match.ai_scored ? (
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">Match {match.score}</span>
          ) : (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-600">Not AI-scored yet</span>
          )}
          <a href={job.apply_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline">
            Open posting <ExternalLink className="size-3.5" />
          </a>
          {appliedAt ? (
            <span className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-700">
                <CheckCircle2 className="size-4" /> Applied <LocalDate iso={appliedAt} />
              </span>
              <button onClick={toggleApplied} disabled={savingApplied} className="cursor-pointer text-xs font-semibold text-muted hover:text-ink hover:underline">
                Undo
              </button>
            </span>
          ) : (
            <Button size="sm" onClick={toggleApplied} loading={savingApplied}>
              <CheckCircle2 className="size-4" /> Mark as applied
            </Button>
          )}
        </div>
      </div>

      {/* agents */}
      <div className="rounded-3xl border border-line bg-white/80 p-5 shadow-sm backdrop-blur">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-bold">
            <Bot className="size-5 text-brand-600" /> Agent crew
          </p>
          {!pipeline ? (
            <Button onClick={() => start(false)} loading={starting} className="bg-gradient-to-r from-brand-600 to-violet-600">
              <Sparkles className="size-4" /> Run AI agents
            </Button>
          ) : active ? (
            <span className="flex items-center gap-2 text-sm font-medium text-brand-700">
              <Loader2 className="size-4 animate-spin" /> Agents are working (about 1–2 min). You can leave this page.
            </span>
          ) : (
            <Button variant="outline" size="sm" onClick={() => start(true)} loading={starting}>
              <RefreshCw className="size-4" /> Re-run from scratch
            </Button>
          )}
        </div>
        <AgentStepper pipeline={pipeline} />
        {(error || pipeline?.status === "failed") && (
          <p className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error ?? pipeline?.error} {pipeline?.status === "failed" && "Click “Re-run” to try again; finished steps are kept."}
          </p>
        )}
        {pipeline?.status === "failed" && (
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => start(false)} loading={starting}>
            <RefreshCw className="size-4" /> Retry failed step
          </Button>
        )}
      </div>

      {/* results */}
      {(brief || variant) && (
        <div>
          <div className="inline-flex rounded-2xl border border-line bg-white p-1 shadow-sm">
            {TABS.map((t) => {
              const disabled = (t.id === "brief" && !brief) || (t.id !== "brief" && !variant) || ((t.id === "pdf" || t.id === "outreach") && !variant?.hasPdf);
              return (
                <button
                  key={t.id}
                  disabled={disabled}
                  onClick={() => setTab(t.id)}
                  className={cn("relative flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40", tab === t.id ? "text-white" : "text-muted hover:text-ink")}
                >
                  {tab === t.id && <motion.span layoutId="ws-tab" className="absolute inset-0 rounded-xl bg-brand-600" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
                  <t.icon className="relative size-4" />
                  <span className="relative">{t.label}</span>
                </button>
              );
            })}
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.25 }} className="mt-5">
              {tab === "brief" && brief && (
                <>
                  {briefMeta && (briefMeta.depth === "light" || briefMeta.reusedFrom) && (
                    <p className="mb-3 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800">
                      {briefMeta.reusedFrom ? (
                        <>
                          Reused research on this company from <LocalDate iso={briefMeta.reusedFrom} /> (role details updated for this job, no new web search).
                        </>
                      ) : null}
                      {briefMeta.reusedFrom && briefMeta.depth === "light" ? " " : null}
                      {briefMeta.depth === "light" ? "Light research: key facts and news from a few searches. Switch to Full in Autopilot settings for deeper research." : null}
                    </p>
                  )}
                  <BriefView brief={brief} />
                </>
              )}
              {tab === "resume" && variant && <TailoredView variant={variant} master={master} />}
              {tab === "pdf" && variant?.hasPdf && <PdfView jobId={jobId} version={variant.updatedAt} />}
              {tab === "outreach" && variant?.hasPdf && <OutreachPanel jobId={jobId} applyUrl={job.apply_url} />}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
