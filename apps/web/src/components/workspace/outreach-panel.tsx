"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  BadgeCheck,
  Check,
  ExternalLink,
  FileCheck2,
  Globe,
  Loader2,
  Mail,
  MailX,
  PenLine,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { draftContactEmail, getOutreach, startOutreach, type ContactView, type OutreachRunView } from "@/lib/actions/outreach";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: "find_people", label: "Finding the right people", icon: Users, hint: "posting → company site → Apollo / Hunter" },
  { id: "write_emails", label: "Writing personal emails", icon: PenLine, hint: "only for confirmed emails" },
  { id: "gmail_drafts", label: "Saving Gmail drafts", icon: Mail, hint: "PDF attached, never sent" },
] as const;

const EMAIL_BADGE: Record<ContactView["email_status"], { label: string; cls: string; icon: typeof Check }> = {
  verified: { label: "Verified", cls: "bg-emerald-50 text-emerald-700", icon: BadgeCheck },
  published: { label: "Published by the company", cls: "bg-emerald-50 text-emerald-700", icon: ShieldCheck },
  likely: { label: "Can't be confirmed", cls: "bg-amber-50 text-amber-800", icon: MailX },
  unverified: { label: "Not verified", cls: "bg-slate-100 text-slate-600", icon: MailX },
  none: { label: "No confirmed email", cls: "bg-slate-100 text-slate-600", icon: MailX },
};

function ContactCard({ c, i, jobId, canDraft, onDrafted }: { c: ContactView; i: number; jobId: string; canDraft: boolean; onDrafted: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const confirmed = c.email_status === "verified" || c.email_status === "published";
  const coolingDown = !!c.email_note?.startsWith("Already contacted");
  // a confirmed contact the automatic run skipped (3-draft limit), or whose draft never reached Gmail
  const showDraftButton = canDraft && confirmed && !coolingDown && (!c.draft || !c.draft.gmail_message_id);

  async function draft() {
    setDrafting(true);
    setDraftError(null);
    const res = await draftContactEmail(jobId, c.id);
    if (res.ok) await onDrafted();
    else setDraftError(res.error);
    setDrafting(false);
  }
  const badge = EMAIL_BADGE[c.email_status];
  return (
    <motion.div
      initial={{ opacity: 0, y: 16, rotateX: -10 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ delay: i * 0.07 }}
      className={cn("rounded-2xl border bg-white p-5 shadow-sm", confirmed ? "border-emerald-200" : "border-line")}
    >
      <div className="flex items-start gap-3">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl text-sm font-bold text-white", c.is_generic ? "bg-gradient-to-br from-slate-500 to-slate-700" : "bg-gradient-to-br from-brand-500 to-violet-600")}>
          {c.is_generic ? <Users className="size-5" /> : c.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{c.name}</p>
          <p className="text-sm text-muted">{c.title ?? "Title unknown"}</p>
        </div>
        {c.rank && <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-bold text-muted">#{c.rank}</span>}
      </div>

      {c.reasoning && <p className="mt-3 text-sm text-ink/80">{c.reasoning}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold", badge.cls)}>
          <badge.icon className="size-3.5" /> {c.email_status === "verified" && c.email_note?.startsWith("Verified by") ? c.email_note : badge.label}
        </span>
        {c.email && confirmed && <span className="font-mono text-ink">{c.email}</span>}
        {c.evidence_url && (
          <a href={c.evidence_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline">
            <Globe className="size-3.5" /> proof
          </a>
        )}
        {c.linkedin_url && (
          <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky-700 hover:underline">
            <ExternalLink className="size-3.5" /> LinkedIn
          </a>
        )}
      </div>
      {c.email_note && !confirmed && <p className="mt-2 text-xs text-muted">{c.email_note}</p>}
      {c.email_note?.startsWith("Already contacted") && !c.draft && (
        <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">{c.email_note}</p>
      )}

      {showDraftButton && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-line p-3">
          <Button size="sm" variant="outline" onClick={draft} loading={drafting}>
            <PenLine className="size-4" /> {drafting ? "Writing…" : "Draft email"}
          </Button>
          <p className="text-xs text-muted">{drafting ? "The AI is writing it (about 30 s), then it's saved to Gmail drafts." : "Not drafted automatically (max 3 per job). Saved as a draft, never sent."}</p>
          {draftError && <p className="w-full text-xs text-rose-700">{draftError}</p>}
        </div>
      )}

      {c.draft && (
        <div className="mt-4 rounded-xl bg-canvas p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Mail className="size-4 shrink-0 text-brand-500" /> {c.draft.subject}
            </p>
            <div className="flex gap-2">
              <button onClick={() => setOpen((o) => !o)} className="cursor-pointer text-xs font-semibold text-brand-600 hover:underline">
                {open ? "Hide" : "Preview"}
              </button>
              {c.draft.gmail_message_id && (
                <a
                  href={`https://mail.google.com/mail/u/0/#drafts?compose=${c.draft.gmail_message_id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <Send className="size-3" /> Open in Gmail
                </a>
              )}
            </div>
          </div>
          {open && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="overflow-hidden">
              <pre className="mt-3 font-sans text-sm whitespace-pre-wrap text-ink/90">{c.draft.body_text}</pre>
              <p className="mt-2 flex items-center gap-1 text-xs text-muted">
                <FileCheck2 className="size-3.5" /> Tailored resume PDF attached · {c.draft.review_notes.join(" · ")}
              </p>
            </motion.div>
          )}
        </div>
      )}
    </motion.div>
  );
}

export function OutreachPanel({ jobId, applyUrl }: { jobId: string; applyUrl: string }) {
  const [run, setRun] = useState<OutreachRunView | null>(null);
  const [contacts, setContacts] = useState<ContactView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = run?.status === "queued" || run?.status === "running";

  const refresh = useCallback(async () => {
    const r = await getOutreach(jobId);
    setRun(r.run);
    setContacts(r.contacts);
    setLoaded(true);
  }, [jobId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, [active, refresh]);

  async function start(force = false) {
    setStarting(true);
    setError(null);
    const res = await startOutreach(jobId, { force });
    setStarting(false);
    if (!res.ok) return setError(res.error);
    setRun({ status: "queued", steps: {}, current_step: null, error: null, summary: {}, updated_at: new Date().toISOString() });
  }

  if (!loaded) return <Loader2 className="size-5 animate-spin text-muted" />;
  const confirmedCount = contacts.filter((c) => c.email_status === "verified" || c.email_status === "published").length;

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-line bg-white/80 p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold">Outreach agents</p>
            <p className="text-xs text-muted">Drafts are only made for emails the company published or Apollo / Hunter verified. Nothing is guessed, nothing is sent.</p>
          </div>
          {!run ? (
            <Button onClick={() => start(false)} loading={starting} className="bg-gradient-to-r from-brand-600 to-violet-600">
              <Users className="size-4" /> Find contacts & draft emails
            </Button>
          ) : active ? (
            <span className="flex items-center gap-2 text-sm font-medium text-brand-700">
              <Loader2 className="size-4 animate-spin" /> Working (about 1–3 min)…
            </span>
          ) : (
            <Button variant="outline" size="sm" onClick={() => start(run.status !== "failed")} loading={starting}>
              <RefreshCw className="size-4" /> {run.status === "failed" ? "Retry" : "Search again"}
            </Button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {STEPS.map((s) => {
            const st = run?.steps?.[s.id]?.status ?? "pending";
            const running = st === "running" || (run?.status === "queued" && s.id === "find_people");
            return (
              <div key={s.id} className={cn("flex items-center gap-3 rounded-2xl border p-4", st === "done" ? "border-emerald-200 bg-emerald-50" : st === "failed" ? "border-rose-200 bg-rose-50" : running ? "border-brand-300 bg-brand-50" : "border-line bg-white")}>
                <span className={cn("grid size-10 place-items-center rounded-xl", st === "done" ? "bg-emerald-500 text-white" : st === "failed" ? "bg-rose-500 text-white" : running ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-400")}>
                  {st === "done" ? <Check className="size-5" strokeWidth={3} /> : st === "failed" ? <XCircle className="size-5" /> : running ? <Loader2 className="size-5 animate-spin" /> : <s.icon className="size-5" />}
                </span>
                <div>
                  <p className="text-sm font-bold">{s.label}</p>
                  <p className="text-xs text-muted">{st === "failed" ? run?.steps?.[s.id]?.error : st === "done" ? "Done" : running ? "Working…" : s.hint}</p>
                </div>
              </div>
            );
          })}
        </div>
        {(error || run?.status === "failed") && <p className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error ?? run?.error}</p>}
        {run?.status === "done" && (
          <p className="mt-3 text-sm">
            <b>{contacts.length}</b> contacts · <b>{confirmedCount}</b> confirmed emails · <b>{contacts.filter((c) => c.draft?.gmail_message_id).length}</b> Gmail drafts
            {run.summary.apollo_calls ? <span className="text-muted"> · {run.summary.apollo_calls} Apollo lookups</span> : null}
            {run.summary.hunter_calls ? <span className="text-muted"> · {run.summary.hunter_calls} Hunter lookups</span> : null}
          </p>
        )}
        {run?.summary.notes?.length ? (
          <ul className="mt-2 space-y-1">
            {run.summary.notes.map((n, i) => (
              <li key={i} className="text-xs text-muted">• {n}</li>
            ))}
          </ul>
        ) : null}
      </div>

      {run?.status === "done" && confirmedCount === 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          No confirmed email for this company, so <b>no draft was made</b> (we never guess). You can still{" "}
          <a href={applyUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
            apply directly
          </a>{" "}
          or message the people below on LinkedIn. This job is now on your{" "}
          <Link href="/apply" className="font-semibold underline">
            Apply manually
          </Link>{" "}
          list so it isn&apos;t forgotten.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2" style={{ perspective: 1000 }}>
        {contacts.map((c, i) => (
          <ContactCard key={c.id} c={c} i={i} jobId={jobId} canDraft={run?.status === "done"} onDrafted={refresh} />
        ))}
      </div>
    </div>
  );
}
