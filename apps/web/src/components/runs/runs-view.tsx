"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ArrowRight, Bot, CheckCircle2, ClipboardCheck, ListChecks, Loader2, Mail, MailX, Send } from "lucide-react";
import { LocalTime } from "@/components/ui/local-time";
import { cn } from "@/lib/utils";

export interface RunRow {
  jobId: string;
  title: string;
  company_name: string;
  company_logo: string | null;
  apply_url: string;
  score: number | null;
  applied: boolean;
  crew: { status: string; steps: Record<string, { status: string }>; error: string | null };
  outreach: { status: string; steps: Record<string, { status: string }>; error: string | null; contacts: number; confirmed: number; drafts: number } | null;
  updatedAt: string;
}

const isActive = (s?: string) => s === "queued" || s === "running";

/** What the user should look at for this job, in plain words. */
function outcome(r: RunRow) {
  if (isActive(r.crew.status) || isActive(r.outreach?.status)) return { key: "working", label: "Agents working…", cls: "bg-brand-50 text-brand-700", icon: Loader2, spin: true };
  if (r.crew.status === "failed" || r.outreach?.status === "failed") return { key: "failed", label: "Needs a retry", cls: "bg-rose-50 text-rose-700", icon: AlertTriangle };
  if (r.applied) return { key: "applied", label: "Applied", cls: "bg-emerald-50 text-emerald-700", icon: CheckCircle2 };
  if (r.outreach?.status === "done" && r.outreach.drafts > 0) return { key: "drafts", label: `${r.outreach.drafts} Gmail draft${r.outreach.drafts > 1 ? "s" : ""} ready`, cls: "bg-emerald-50 text-emerald-700", icon: Mail };
  if (r.outreach?.status === "done") return { key: "manual", label: "Apply manually", cls: "bg-amber-50 text-amber-800", icon: MailX };
  return { key: "resume", label: "Resume ready, outreach not run", cls: "bg-slate-100 text-slate-600", icon: Send };
}

// "Drafts ready" first: those are the emails waiting for you in Gmail
const FILTERS = [
  { key: "drafts", label: "Drafts ready" },
  { key: "all", label: "All" },
  { key: "manual", label: "Apply manually" },
  { key: "resume", label: "Outreach not run" },
  { key: "applied", label: "Applied" },
  { key: "failed", label: "Needs retry" },
] as const;

function Dot({ status }: { status?: string }) {
  return (
    <span
      className={cn(
        "inline-block size-2.5 rounded-full",
        status === "done" ? "bg-emerald-500" : status === "failed" ? "bg-rose-500" : isActive(status) || status === "running" ? "animate-pulse bg-brand-500" : "bg-slate-200",
      )}
    />
  );
}

export function RunsView({ rows }: { rows: RunRow[] }) {
  const withOutcome = rows.map((r) => ({ r, o: outcome(r) }));
  // open on "Drafts ready" when there are drafts waiting, otherwise show everything
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>(() => (withOutcome.some((x) => x.o.key === "drafts") ? "drafts" : "all"));
  const count = (k: string) => (k === "all" ? rows.length : withOutcome.filter((x) => x.o.key === k).length);
  const shown = withOutcome.filter((x) => filter === "all" || x.o.key === filter);
  const totalDrafts = rows.reduce((n, r) => n + (r.outreach?.drafts ?? 0), 0);

  const tiles = [
    { label: "Jobs run by the agent crew", value: rows.length, icon: Bot, tone: "from-brand-500 to-violet-600" },
    { label: "Outreach runs", value: rows.filter((r) => r.outreach).length, icon: Send, tone: "from-sky-500 to-blue-600" },
    { label: "Gmail drafts created", value: totalDrafts, icon: Mail, tone: "from-emerald-500 to-teal-600" },
    { label: "Applied", value: rows.filter((r) => r.applied).length, icon: ClipboardCheck, tone: "from-amber-400 to-orange-500" },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight">
          <ListChecks className="size-7 text-brand-600" /> Agent runs
        </h1>
        <p className="mt-1 text-muted">Every job your agents worked on, and where each one stands. Click a job to open its workspace.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" style={{ perspective: 1000 }}>
        {tiles.map((t, i) => (
          <motion.div
            key={t.label}
            initial={{ opacity: 0, rotateX: -15, y: 12 }}
            animate={{ opacity: 1, rotateX: 0, y: 0 }}
            transition={{ delay: i * 0.07 }}
            className="flex items-center gap-4 rounded-2xl border border-line bg-white p-5 shadow-sm"
          >
            <span className={cn("grid size-12 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-lg", t.tone)}>
              <t.icon className="size-6" />
            </span>
            <div>
              <p className="text-3xl font-extrabold tabular-nums">{t.value}</p>
              <p className="text-xs text-muted">{t.label}</p>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "cursor-pointer rounded-xl border px-3 py-1.5 text-sm font-semibold transition-colors",
              filter === f.key ? "border-brand-600 bg-brand-600 text-white" : "border-line bg-white text-muted hover:text-ink",
            )}
          >
            {f.label} <span className="opacity-70">({count(f.key)})</span>
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line bg-white p-10 text-center">
          <Bot className="mx-auto size-10 text-slate-300" />
          <p className="mt-3 font-semibold">No agent runs yet</p>
          <p className="mt-1 text-sm text-muted">
            Open a job on the{" "}
            <Link href="/jobs" className="font-semibold text-brand-600 hover:underline">
              Jobs
            </Link>{" "}
            page and click “Run AI agents”.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          <AnimatePresence initial={false}>
            {shown.map(({ r, o }) => (
              <motion.li key={r.jobId} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <Link
                  href={`/jobs/${r.jobId}`}
                  className="group flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
                >
                  {r.company_logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.company_logo} alt="" className="size-11 rounded-xl border border-line object-contain p-1" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 font-bold text-white">{r.company_name[0]?.toUpperCase()}</span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{r.title}</p>
                    <p className="text-sm text-muted">
                      {r.company_name}
                      {r.score != null && <span className="ml-2 font-semibold text-emerald-700">Match {r.score}</span>}
                      <span className="ml-2">
                        · <LocalTime iso={r.updatedAt} />
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-muted">
                    <span className="flex items-center gap-1.5" title="Agent crew: research · tailor · PDF">
                      Crew
                      {["research", "tailor", "pdf"].map((s) => (
                        <Dot key={s} status={r.crew.steps?.[s]?.status ?? (isActive(r.crew.status) ? "queued" : undefined)} />
                      ))}
                    </span>
                    <span className="flex items-center gap-1.5" title="Outreach: people · emails · drafts">
                      Outreach
                      {r.outreach ? (
                        ["find_people", "write_emails", "gmail_drafts"].map((s) => <Dot key={s} status={r.outreach?.steps?.[s]?.status ?? r.outreach?.status} />)
                      ) : (
                        <span>not run</span>
                      )}
                    </span>
                    {r.outreach?.status === "done" && (
                      <span>
                        {r.outreach.contacts} contacts · {r.outreach.confirmed} confirmed
                      </span>
                    )}
                  </div>

                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold", o.cls)}>
                    <o.icon className={cn("size-3.5", o.spin && "animate-spin")} /> {o.label}
                  </span>
                  <ArrowRight className="size-4 text-slate-300 transition-transform group-hover:translate-x-1 group-hover:text-brand-600" />
                </Link>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}
