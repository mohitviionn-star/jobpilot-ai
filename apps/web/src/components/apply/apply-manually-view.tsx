"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Bot, CheckCircle2, ClipboardCheck, Download, ExternalLink, MailX, UserRound, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setMatchStatus } from "@/lib/actions/jobs";
import { getTailoredPdfUrl } from "@/lib/actions/pipeline";
import { cn } from "@/lib/utils";
import { LocalDate } from "@/components/ui/local-time";

export interface ManualJob {
  jobId: string;
  score: number;
  verdict: string | null;
  applied: boolean;
  appliedAt: string | null;
  title: string;
  company_name: string;
  company_logo: string | null;
  location: string | null;
  work_mode: string;
  apply_url: string;
  publisher: string | null;
  checkedAt: string;
  linkedin: { name: string; title: string | null; url: string }[];
}

function JobRow({ job, i, onToggle }: { job: ManualJob; i: number; onToggle: (applied: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState<null | "pdf" | "status">(null);
  const [error, setError] = useState<string | null>(null);

  async function openPdf() {
    setBusy("pdf");
    const res = await getTailoredPdfUrl(job.jobId);
    setBusy(null);
    if (res.ok && res.data) window.open(res.data.url, "_blank", "noopener");
    else setError(res.ok ? "PDF not ready" : res.error);
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ delay: i * 0.04 }}
      className={cn("rounded-2xl border bg-white p-5 shadow-sm", job.applied ? "border-emerald-200 bg-emerald-50/40" : "border-line")}
    >
      <div className="flex flex-wrap items-start gap-4">
        {job.company_logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={job.company_logo} alt="" className="size-12 rounded-xl border border-line object-contain p-1" referrerPolicy="no-referrer" />
        ) : (
          <span className="grid size-12 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 font-bold text-white">{job.company_name[0]?.toUpperCase()}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-bold">{job.title}</p>
          <p className="text-sm text-muted">
            {job.company_name}
            {job.location ? ` · ${job.location.slice(0, 50)}` : ""} · {job.work_mode} · via {job.publisher}
          </p>
          {job.verdict && <p className="mt-1.5 text-sm text-ink/80">{job.verdict}</p>}
          {job.applied ? (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="size-3.5" /> Applied {job.appliedAt ? <LocalDate iso={job.appliedAt} /> : ""}
            </p>
          ) : (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
              <MailX className="size-3.5" /> No confirmed email, so apply directly
            </p>
          )}
          {job.linkedin.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="text-muted">Also reach out on LinkedIn:</span>
              {job.linkedin.map((p) => (
                <a key={p.url} href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline">
                  <UserRound className="size-3.5" /> {p.name}
                  {p.title ? <span className="font-normal text-muted">({p.title})</span> : null}
                </a>
              ))}
            </div>
          )}
          {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
        </div>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">Match {job.score}</span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <a href={job.apply_url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-600 px-3 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700">
          <ExternalLink className="size-4" /> Apply on the posting
        </a>
        <Button variant="outline" size="sm" onClick={openPdf} loading={busy === "pdf"}>
          <Download className="size-4" /> Tailored resume
        </Button>
        <Link href={`/jobs/${job.jobId}`} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-3 text-sm font-semibold hover:bg-canvas">
          <Bot className="size-4" /> Workspace
        </Link>
        <Button
          variant={job.applied ? "ghost" : "secondary"}
          size="sm"
          className="ml-auto"
          loading={busy === "status"}
          onClick={async () => {
            setBusy("status");
            await onToggle(!job.applied);
            setBusy(null);
          }}
        >
          {job.applied ? (
            <>
              <RotateCcw className="size-4" /> Undo
            </>
          ) : (
            <>
              <CheckCircle2 className="size-4" /> I applied
            </>
          )}
        </Button>
      </div>
    </motion.li>
  );
}

export function ApplyManuallyView({ jobs: initial }: { jobs: ManualJob[] }) {
  const [jobs, setJobs] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const todo = jobs.filter((j) => !j.applied);
  const done = jobs.filter((j) => j.applied);

  async function toggle(jobId: string, applied: boolean) {
    setJobs((js) => js.map((j) => (j.jobId === jobId ? { ...j, applied, appliedAt: applied ? new Date().toISOString() : null } : j)));
    const res = await setMatchStatus(jobId, applied ? "applied" : "new");
    if (!res.ok) {
      setJobs((js) => js.map((j) => (j.jobId === jobId ? { ...j, applied: !applied } : j)));
      setError(res.error);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight">
            <ClipboardCheck className="size-7 text-brand-600" /> Apply manually
          </h1>
          <p className="mt-1 max-w-2xl text-muted">
            Good matches where JobPilot couldn&apos;t find a <b>confirmed</b> email (we never guess). Don&apos;t rely on email alone: apply on the posting with your tailored resume.
          </p>
        </div>
        <div className="flex gap-3 text-sm">
          <span className="rounded-2xl border border-line bg-white px-4 py-2 font-semibold shadow-sm">{todo.length} to apply</span>
          <span className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 font-semibold text-emerald-700 shadow-sm">{done.length} applied</span>
        </div>
      </div>
      {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

      {jobs.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line bg-white p-10 text-center">
          <ClipboardCheck className="mx-auto size-10 text-slate-300" />
          <p className="mt-3 font-semibold">Nothing here yet</p>
          <p className="mt-1 text-sm text-muted">When outreach can&apos;t confirm an email for a job, it shows up here so it never gets forgotten.</p>
        </div>
      ) : (
        <>
          <section>
            <h2 className="mb-3 text-lg font-bold">To apply ({todo.length})</h2>
            {todo.length ? (
              <ul className="space-y-3">
                <AnimatePresence>
                  {todo.map((j, i) => (
                    <JobRow key={j.jobId} job={j} i={i} onToggle={(a) => toggle(j.jobId, a)} />
                  ))}
                </AnimatePresence>
              </ul>
            ) : (
              <p className="text-sm text-muted">All caught up 🎉</p>
            )}
          </section>
          {done.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-bold text-emerald-800">Applied ({done.length})</h2>
              <ul className="space-y-3">
                <AnimatePresence>
                  {done.map((j, i) => (
                    <JobRow key={j.jobId} job={j} i={i} onToggle={(a) => toggle(j.jobId, a)} />
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
