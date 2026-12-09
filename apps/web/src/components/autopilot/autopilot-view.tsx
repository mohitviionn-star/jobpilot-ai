"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Bot, Check, Clock, Loader2, Mail, MailX, Plane, Play, Save, Search, Sparkles, Wallet, XCircle } from "lucide-react";
import type { AiQuality, AutopilotJob, AutopilotSettings } from "@jobpilot/shared";
import { Button } from "@/components/ui/button";
import { getAutopilot, runAutopilotNow, saveAutopilotSettings, type AutopilotRunView } from "@/lib/actions/autopilot";
import { COST, estimateRunCost, usd } from "@/lib/autopilot/cost";
import { cn } from "@/lib/utils";

type Data = Awaited<ReturnType<typeof getAutopilot>>;

const timeLabel = (h: number, m = 0) => `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn("relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors", checked ? "bg-brand-600" : "bg-slate-200")}
    >
      <motion.span layout transition={{ type: "spring", stiffness: 600, damping: 32 }} className={cn("absolute top-1 size-5 rounded-full bg-white shadow", checked ? "right-1" : "left-1")} />
    </button>
  );
}

const DEPTHS = [
  { id: "full", label: "Full" },
  { id: "light", label: "Light" },
  { id: "off", label: "Off" },
] as const;
const depthHint = (depth: AutopilotSettings["research_depth"], quality: AiQuality) => {
  const price = usd(COST[quality].research[depth]);
  return {
    full: `Deepest research: most personal emails (~${price} per job)`,
    light: `Key facts, news and talking points: still personal emails (~${price} per job)`,
    off: "No research: resume and emails use the job post only (no cost)",
  }[depth];
};

const QUALITIES = [
  { id: "best", label: "Best" },
  { id: "economy", label: "Economy" },
] as const;
const QUALITY_HINT = {
  best: "Opus writes your resume, emails and research: the most polished results",
  economy: "Haiku does every step: good results for a fraction of the cost",
} as const;

/** A small pill-style radio group (Full / Light / Off, Best / Economy). */
function Segmented<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void; disabled?: (id: T) => boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl border border-line bg-white p-0.5">
      {options.map((o) => {
        const off = disabled?.(o.id) ?? false;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            disabled={off}
            title={off ? "Turned off on this server" : undefined}
            onClick={() => onChange(o.id)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors",
              off ? "cursor-not-allowed text-slate-300" : "cursor-pointer",
              value === o.id ? "bg-brand-600 text-white" : !off && "text-muted hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Live estimate of what one run costs with the settings on screen (updates before saving). */
function CostCard({ settings }: { settings: AutopilotSettings }) {
  const c = estimateRunCost(settings);
  const range = (a: number, b: number) => (usd(a) === usd(b) ? `~${usd(a)}` : `~${usd(a)}–${usd(b)}`);
  return (
    <div className="mt-4 rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-sm">
      <p className="flex items-center gap-2 font-bold">
        <Wallet className="size-4 text-brand-600" /> Estimated cost
        <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-brand-700">{settings.ai_quality === "best" ? "Best quality" : "Economy"}</span>
      </p>
      <dl className="mt-2 space-y-1.5">
        <div className="flex flex-wrap justify-between gap-x-3">
          <dt className="text-muted">Per job</dt>
          <dd className="text-right">
            <b>~{usd(c.perJob)}</b>
            {c.parts.length > 0 && <span className="text-xs text-muted"> ({c.parts.map((p) => `${p.label} ${usd(p.amount)}`).join(" · ")})</span>}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted">Per run</dt>
          <dd>
            <b>{range(c.runLow, c.runHigh)}</b>
            <span className="text-xs text-muted">
              {" "}
              ({settings.daily_count} job{settings.daily_count > 1 ? "s" : ""} + job scoring)
            </span>
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted">Per month</dt>
          <dd>
            <b>{range(c.monthLow, c.monthHigh)}</b>
            <span className="text-xs text-muted"> (if it runs every day)</span>
          </dd>
        </div>
        {c.apolloCredits > 0 && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Plus</dt>
            <dd className="text-xs">up to {c.apolloCredits} Apollo credits per run (if Apollo is connected)</dd>
          </div>
        )}
      </dl>
      <p className="mt-2 text-xs text-muted">Estimates. Less when a company was researched in the last 30 days.</p>
    </div>
  );
}

function Row({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
      {children}
    </div>
  );
}

function NumberField({ value, min, max, suffix, onChange }: { value: number; min: number; max: number; suffix: string; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))}
        className="h-9 w-20 rounded-xl border border-line bg-white px-3 text-right font-semibold tabular-nums focus:border-brand-400 focus:outline-none"
      />
      <span className="text-muted">{suffix}</span>
    </label>
  );
}

const JOB_STATUS: Record<AutopilotJob["status"], { label: string; cls: string; icon: typeof Check; spin?: boolean }> = {
  queued: { label: "Waiting", cls: "bg-slate-100 text-slate-500", icon: Clock },
  crew: { label: "Research + resume…", cls: "bg-brand-50 text-brand-700", icon: Loader2, spin: true },
  outreach: { label: "Finding people + drafting…", cls: "bg-violet-50 text-violet-700", icon: Loader2, spin: true },
  done: { label: "Done", cls: "bg-emerald-50 text-emerald-700", icon: Check },
  failed: { label: "Failed", cls: "bg-rose-50 text-rose-700", icon: XCircle },
};

const PHASES = [
  { id: "search", label: "Searching for new jobs", icon: Search },
  { id: "pick", label: "Picking today's best matches", icon: Sparkles },
  { id: "jobs", label: "Agents working on each job", icon: Bot },
];

function RunCard({ run, today }: { run: AutopilotRunView; today: string }) {
  const running = run.status === "running";
  const phaseIdx = PHASES.findIndex((p) => p.id === run.phase);
  return (
    <motion.div layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl border border-line bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold">
          {run.run_date === today ? "Today" : new Date(`${run.run_date}T12:00:00`).toDateString()}
          <span className="ml-2 text-xs font-medium text-muted">{run.trigger === "manual" ? "started by you" : "scheduled"}</span>
        </p>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
            running ? "bg-brand-50 text-brand-700" : run.status === "done" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700",
          )}
        >
          {running ? <Loader2 className="size-3.5 animate-spin" /> : run.status === "done" ? <Check className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
          {running ? "Running" : run.status === "done" ? "Finished" : "Failed"}
        </span>
      </div>

      {running && (
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {PHASES.map((p, i) => (
            <div key={p.id} className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold", i < phaseIdx ? "border-emerald-200 bg-emerald-50 text-emerald-700" : i === phaseIdx ? "border-brand-300 bg-brand-50 text-brand-700" : "border-line text-muted")}>
              {i < phaseIdx ? <Check className="size-4" /> : i === phaseIdx ? <Loader2 className="size-4 animate-spin" /> : <p.icon className="size-4" />}
              {p.label}
            </div>
          ))}
        </div>
      )}

      {run.status !== "running" && (
        <p className="mt-3 text-sm">
          {run.summary.new_matches != null && (
            <>
              <b>{run.summary.new_matches}</b> new matches ·{" "}
            </>
          )}
          <b>{run.summary.picked ?? 0}</b> jobs worked on · <b>{run.summary.drafts ?? 0}</b> Gmail drafts
          {run.summary.manual ? (
            <>
              {" "}
              · <b>{run.summary.manual}</b> to{" "}
              <Link href="/apply" className="font-semibold text-brand-600 hover:underline">
                apply manually
              </Link>
            </>
          ) : null}
        </p>
      )}
      {run.error && <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{run.error}</p>}

      {run.jobs.length > 0 && (
        <ul className="mt-4 space-y-2">
          {run.jobs.map((j) => {
            const st = JOB_STATUS[j.status];
            return (
              <li key={j.job_id}>
                <Link href={`/jobs/${j.job_id}`} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3 transition-colors hover:border-brand-300 hover:bg-brand-50/30">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{j.title}</p>
                    <p className="text-xs text-muted">
                      {j.company} · Match {j.score}
                      {j.note ? ` · ${j.note}` : ""}
                    </p>
                  </div>
                  {j.status === "done" && j.drafts != null && (
                    <span className={cn("inline-flex items-center gap-1 text-xs font-semibold", j.drafts ? "text-emerald-700" : "text-amber-700")}>
                      {j.drafts ? <Mail className="size-3.5" /> : <MailX className="size-3.5" />} {j.drafts} draft{j.drafts === 1 ? "" : "s"}
                    </span>
                  )}
                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", st.cls)}>
                    <st.icon className={cn("size-3.5", st.spin && "animate-spin")} /> {st.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {run.summary.notes?.length ? (
        <ul className="mt-3 space-y-1">
          {run.summary.notes.map((n, i) => (
            <li key={i} className="text-xs text-muted">
              • {n}
            </li>
          ))}
        </ul>
      ) : null}
    </motion.div>
  );
}

export function AutopilotView({ initial }: { initial: Data }) {
  const [data, setData] = useState(initial);
  const [form, setForm] = useState<AutopilotSettings>(initial.settings);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(data.settings);
  const running = data.runs.some((r) => r.status === "running");
  const set = <K extends keyof AutopilotSettings>(k: K, v: AutopilotSettings[K]) => setForm((f) => ({ ...f, [k]: v }));

  const refresh = useCallback(async () => setData(await getAutopilot()), []);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [running, refresh]);

  async function save() {
    setSaving(true);
    const res = await saveAutopilotSettings(form);
    setSaving(false);
    setMsg(res.ok ? { ok: true, text: form.enabled ? `Saved. Autopilot runs daily after ${timeLabel(form.run_hour, form.run_minute)} (${data.timezone}).` : "Saved. Autopilot is off." } : { ok: false, text: res.error });
    if (res.ok) await refresh();
  }

  /** The ON/OFF switch saves immediately (it's the one setting that must never look on while being off). */
  async function toggleEnabled(enabled: boolean) {
    const next = { ...data.settings, enabled };
    setForm((f) => ({ ...f, enabled }));
    const res = await saveAutopilotSettings(next);
    if (!res.ok) {
      setForm((f) => ({ ...f, enabled: !enabled }));
      return setMsg({ ok: false, text: res.error });
    }
    setMsg({ ok: true, text: enabled ? `Autopilot is ON. It runs every day after ${timeLabel(next.run_hour, next.run_minute)} (${data.timezone}).` : "Autopilot is OFF." });
    await refresh();
  }

  async function runNow() {
    if (dirty) await save();
    setStarting(true);
    const res = await runAutopilotNow();
    setStarting(false);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setMsg({ ok: true, text: "Autopilot started. This takes a few minutes per job; you can leave this page." });
    await refresh();
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight">
            <Plane className="size-7 text-brand-600" /> Autopilot
          </h1>
          <p className="mt-1 max-w-2xl text-muted">
            Every day JobPilot finds new jobs, picks your best matches, tailors your resume and drafts emails to confirmed contacts. You wake up to drafts in Gmail; nothing is ever sent.
          </p>
        </div>
        <Button onClick={runNow} loading={starting} disabled={running} className="bg-gradient-to-r from-brand-600 to-violet-600">
          <Play className="size-4" /> {running ? "Running…" : "Run now"}
        </Button>
      </div>

      <AnimatePresence>
        {msg && (
          <motion.p initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cn("rounded-xl px-4 py-3 text-sm", msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700")}>
            {msg.text}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* settings */}
        <div className="rounded-3xl border border-line bg-white p-6 shadow-sm lg:col-span-2">
          <div className={cn("flex items-center justify-between gap-3 rounded-2xl p-4", form.enabled ? "bg-gradient-to-r from-brand-50 to-violet-50" : "bg-canvas")}>
            <div>
              <p className="font-bold">{form.enabled ? "Autopilot is ON" : "Autopilot is OFF"}</p>
              <p className="text-xs text-muted">{form.enabled ? `Runs every day after ${timeLabel(form.run_hour, form.run_minute)}` : "Turn on to run every day"}</p>
            </div>
            <Toggle checked={form.enabled} onChange={(v) => void toggleEnabled(v)} />
          </div>

          <div className="mt-2">
            <Row title="Jobs per day" hint="How many of your best new matches get the full treatment">
              <NumberField value={form.daily_count} min={1} max={10} suffix="jobs" onChange={(v) => set("daily_count", v)} />
            </Row>
            <Row title="Run time" hint={`Your timezone: ${data.timezone} (change it in Profile)`}>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Hour"
                  value={form.run_hour}
                  onChange={(e) => set("run_hour", Number(e.target.value))}
                  className="h-9 rounded-xl border border-line bg-white px-2 text-sm font-semibold focus:border-brand-400 focus:outline-none"
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>
                      {`${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`}
                    </option>
                  ))}
                </select>
                <span className="font-bold text-muted">:</span>
                <select
                  aria-label="Minute"
                  value={form.run_minute - (form.run_minute % 5)}
                  onChange={(e) => set("run_minute", Number(e.target.value))}
                  className="h-9 rounded-xl border border-line bg-white px-2 text-sm font-semibold focus:border-brand-400 focus:outline-none"
                >
                  {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => (
                    <option key={m} value={m}>
                      {String(m).padStart(2, "0")}
                    </option>
                  ))}
                </select>
              </div>
            </Row>
            <Row title="Minimum match score" hint="Only jobs scoring at least this much are picked">
              <NumberField value={form.min_score} min={0} max={100} suffix="/ 100" onChange={(v) => set("min_score", v)} />
            </Row>
            <Row title="Search for new jobs first" hint="Off = only work through matches you already have">
              <Toggle checked={form.run_search} onChange={(v) => set("run_search", v)} />
            </Row>
            <Row title="Outreach (Gmail drafts)" hint="Off = research + tailored resume only">
              <Toggle checked={form.run_outreach} onChange={(v) => set("run_outreach", v)} />
            </Row>
            <Row title="AI quality" hint={data.bestAllowed ? QUALITY_HINT[form.ai_quality] : `${QUALITY_HINT.economy}. Best is turned off on this server.`}>
              <Segmented label="AI quality" value={form.ai_quality} options={QUALITIES} onChange={(v) => set("ai_quality", v)} disabled={(id) => id === "best" && !data.bestAllowed} />
            </Row>
            <Row title="Company research" hint={depthHint(form.research_depth, form.ai_quality)}>
              <Segmented label="Company research depth" value={form.research_depth} options={DEPTHS} onChange={(v) => set("research_depth", v)} />
            </Row>
            <Row title="Person cooldown" hint="Never email the same address again within">
              <NumberField value={form.person_cooldown_days} min={0} max={365} suffix="days" onChange={(v) => set("person_cooldown_days", v)} />
            </Row>
            <Row title="Company cooldown" hint="Skip companies you contacted within">
              <NumberField value={form.company_cooldown_days} min={0} max={365} suffix="days" onChange={(v) => set("company_cooldown_days", v)} />
            </Row>
          </div>
          <CostCard settings={form} />
          <Button onClick={save} loading={saving} disabled={!dirty} className="mt-4 w-full">
            <Save className="size-4" /> {dirty ? "Save settings" : "Saved"}
          </Button>
        </div>

        {/* runs */}
        <div className="space-y-4 lg:col-span-3">
          <h2 className="text-lg font-bold">Recent runs</h2>
          {data.runs.length ? (
            data.runs.map((r) => <RunCard key={r.id} run={r} today={data.today} />)
          ) : (
            <div className="rounded-3xl border border-dashed border-line bg-white p-10 text-center">
              <Plane className="mx-auto size-10 text-slate-300" />
              <p className="mt-3 font-semibold">No runs yet</p>
              <p className="mt-1 text-sm text-muted">Press “Run now” to try it once, or turn Autopilot on for daily runs.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
