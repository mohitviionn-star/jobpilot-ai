"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, type Variants } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Mail,
  MailCheck,
  PenLine,
  RefreshCw,
  ShieldCheck,
  Target,
  Unplug,
  X,
} from "lucide-react";
import type { ConnectorDefinition, ProviderId } from "@jobpilot/connectors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { TiltCard } from "@/components/ui/tilt-card";
import { connectApiKey, disconnect, sendTestDraft, setJobSource, testConnection } from "@/lib/actions/connectors";
import { cn } from "@/lib/utils";

export interface ConnectionView {
  provider: ProviderId;
  status: "connected" | "expired" | "error" | "revoked";
  account_label: string | null;
  account_avatar_url: string | null;
  expires_at: string | null;
  last_health_check_at: string | null;
  last_error: string | null;
  created_at: string;
}

const BRAND: Record<ProviderId, { icon: typeof Mail; tile: string; glow: string }> = {
  gmail: { icon: Mail, tile: "from-rose-500 to-orange-400", glow: "shadow-rose-500/30" },
  linkedin: { icon: PenLine, tile: "from-sky-500 to-blue-700", glow: "shadow-sky-600/30" },
  apollo: { icon: Target, tile: "from-amber-400 to-yellow-600", glow: "shadow-amber-500/30" },
  hunter: { icon: MailCheck, tile: "from-orange-500 to-red-500", glow: "shadow-orange-500/30" },
};

const KEY_HELP: Partial<Record<ProviderId, { placeholder: string; where: string }>> = {
  apollo: { placeholder: "Paste your Apollo API key", where: "Apollo → Settings → API" },
  hunter: { placeholder: "Paste your Hunter API key", where: "Hunter → API → API keys" },
};

const STATUS_UI = {
  connected: { label: "Connected", dot: "bg-emerald-500", text: "text-emerald-700", bg: "bg-emerald-50" },
  expired: { label: "Reconnect needed", dot: "bg-amber-500", text: "text-amber-700", bg: "bg-amber-50" },
  error: { label: "Error", dot: "bg-rose-500", text: "text-rose-700", bg: "bg-rose-50" },
  revoked: { label: "Revoked", dot: "bg-slate-400", text: "text-slate-600", bg: "bg-slate-100" },
  none: { label: "Not connected", dot: "bg-slate-300", text: "text-slate-500", bg: "bg-slate-100" },
} as const;

const container: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.1 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 24, rotateX: -12 },
  show: { opacity: 1, y: 0, rotateX: 0, transition: { type: "spring", stiffness: 160, damping: 20 } },
};

function timeAgo(iso: string | null) {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

function Toast({ ok, text, onClose }: { ok: boolean; text: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <motion.div
      initial={{ opacity: 0, y: -20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -20, scale: 0.95 }}
      className={cn(
        "fixed top-5 left-1/2 z-50 flex max-w-lg -translate-x-1/2 items-start gap-3 rounded-2xl px-5 py-3.5 text-sm font-medium shadow-2xl",
        ok ? "bg-emerald-600 text-white" : "bg-rose-600 text-white",
      )}
      role="status"
    >
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
      <span className="flex-1">{text}</span>
      <button onClick={onClose} className="cursor-pointer opacity-80 hover:opacity-100" aria-label="Close">
        <X className="size-4" />
      </button>
    </motion.div>
  );
}

/** A link styled like a button (a real <a>, not a button inside a link) */
function LinkButton({ href, children, variant = "primary", className }: { href: string; children: React.ReactNode; variant?: "primary" | "outline"; className?: string }) {
  return (
    <motion.a
      href={href}
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.97 }}
      className={cn(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition-colors",
        variant === "primary" ? "bg-brand-600 text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700" : "border border-line bg-white text-ink hover:bg-canvas",
        className,
      )}
    >
      {children}
    </motion.a>
  );
}

function ConnectorCard({
  def,
  connection,
  configured,
  notify,
}: {
  def: ConnectorDefinition;
  connection: ConnectionView | undefined;
  configured: boolean;
  notify: (ok: boolean, text: string) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<null | "test" | "draft" | "disconnect" | "key">(null);
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [apiKey, setApiKey] = useState("");

  const brand = BRAND[def.id];
  const Icon = brand.icon;
  const status = connection ? STATUS_UI[connection.status] : STATUS_UI.none;
  const isConnected = connection?.status === "connected";

  async function run<T>(kind: typeof busy, fn: () => Promise<T>) {
    setBusy(kind);
    try {
      return await fn();
    } finally {
      setBusy(null);
      startTransition(() => router.refresh());
    }
  }

  const onTest = () =>
    run("test", async () => {
      const res = await testConnection(def.id);
      notify(res.ok, res.ok ? (res.data?.detail ?? "Working") : res.error);
    });

  const onDraft = () =>
    run("draft", async () => {
      const res = await sendTestDraft();
      if (res.ok && res.data) {
        notify(true, "Test draft created in your Gmail. Opening it…");
        window.open(res.data.url, "_blank", "noopener");
      } else if (!res.ok) notify(false, res.error);
    });

  const onDisconnect = () =>
    run("disconnect", async () => {
      const res = await disconnect(def.id);
      setConfirmDisconnect(false);
      notify(res.ok, res.ok ? `${def.name} disconnected` : res.error);
    });

  const onKeySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    run("key", async () => {
      const res = await connectApiKey(def.id, apiKey);
      if (res.ok) {
        setApiKey("");
        setShowKeyForm(false);
        notify(true, `${def.name} connected! Your key is stored encrypted.`);
      } else notify(false, res.error);
    });
  };
  const keyHelp = KEY_HELP[def.id];

  return (
    <TiltCard max={6} glare={false} className="h-full">
      <div className="relative flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-white p-6 shadow-xl shadow-slate-900/5">
        {/* glow when connected */}
        <AnimatePresence>
          {isConnected && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={cn("pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-gradient-to-br blur-3xl", brand.tile, "opacity-20")}
            />
          )}
        </AnimatePresence>

        <div className="relative flex items-start justify-between" style={{ transform: "translateZ(30px)" }}>
          <motion.div
            whileHover={{ rotate: -8, scale: 1.05 }}
            className={cn("grid size-14 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-lg", brand.tile, brand.glow)}
          >
            <Icon className="size-7" />
          </motion.div>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", status.bg, status.text)}>
            <span className="relative flex size-2">
              {isConnected && <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-60", status.dot)} />}
              <span className={cn("relative inline-flex size-2 rounded-full", status.dot)} />
            </span>
            {status.label}
          </span>
        </div>

        <h3 className="relative mt-5 text-lg font-bold">{def.name}</h3>
        <p className="relative mt-1 text-sm text-muted">{def.tagline}</p>

        {/* connected account */}
        <AnimatePresence mode="wait">
          {connection ? (
            <motion.div
              key="account"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="relative mt-4 overflow-hidden"
            >
              <div className="flex items-center gap-3 rounded-2xl bg-canvas p-3">
                {connection.account_avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={connection.account_avatar_url} alt="" className="size-9 rounded-full" referrerPolicy="no-referrer" />
                ) : (
                  <span className="grid size-9 place-items-center rounded-full bg-white text-muted">
                    <KeyRound className="size-4" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{connection.account_label ?? "Connected account"}</p>
                  <p className="text-xs text-muted">Checked {timeAgo(connection.last_health_check_at)}</p>
                </div>
              </div>
              {connection.last_error && connection.status !== "connected" && (
                <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{connection.last_error}</p>
              )}
            </motion.div>
          ) : (
            <motion.ul key="perms" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative mt-4 space-y-1.5">
              {def.permissions.map((p) => (
                <li key={p} className="flex items-start gap-2 text-xs text-muted">
                  <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-500" /> {p}
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>

        {/* API key form (Apollo, Hunter) */}
        <AnimatePresence>
          {showKeyForm && (
            <motion.form
              onSubmit={onKeySubmit}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="relative mt-4 overflow-hidden"
            >
              <div className="relative">
                <Lock className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="password"
                  autoComplete="off"
                  placeholder={keyHelp?.placeholder ?? "Paste your API key"}
                  className="pl-10"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  required
                />
              </div>
              <p className="mt-1.5 text-xs text-muted">
                Find it in{" "}
                <a href={def.docsUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand-600 hover:underline">
                  {keyHelp?.where ?? def.name}
                </a>
                . We verify it, then store it encrypted.
              </p>
              <div className="mt-3 flex gap-2">
                <Button type="submit" size="sm" loading={busy === "key"} className="flex-1">
                  Verify & connect
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setShowKeyForm(false)}>
                  Cancel
                </Button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        <p className="relative mt-4 text-[11px] font-medium tracking-wide text-slate-400 uppercase">{def.usedIn}</p>

        {/* actions */}
        <div className="relative mt-auto flex flex-wrap gap-2 pt-5">
          {!configured ? (
            <span className="w-full rounded-xl bg-amber-50 px-3 py-2 text-center text-xs font-medium text-amber-800">
              Setup needed: app credentials not configured yet
            </span>
          ) : !connection || connection.status === "expired" || connection.status === "revoked" ? (
            def.kind === "oauth" ? (
              <LinkButton href={`/api/connect/${def.id}`} className="flex-1">
                <Link2 className="size-4" /> {connection ? "Reconnect" : `Connect ${def.name}`}
              </LinkButton>
            ) : (
              !showKeyForm && (
                <Button className="flex-1" size="sm" onClick={() => setShowKeyForm(true)}>
                  <KeyRound className="size-4" /> {connection ? "Update key" : "Add API key"}
                </Button>
              )
            )
          ) : (
            <>
              <Button variant="secondary" size="sm" onClick={onTest} loading={busy === "test"} disabled={!!busy}>
                <RefreshCw className="size-4" /> Test
              </Button>
              {def.id === "gmail" && isConnected && (
                <Button variant="outline" size="sm" onClick={onDraft} loading={busy === "draft"} disabled={!!busy}>
                  <Mail className="size-4" /> Test draft
                </Button>
              )}
              {connection.status === "error" && def.kind === "oauth" && (
                <LinkButton href={`/api/connect/${def.id}`} variant="outline">
                  <Link2 className="size-4" /> Reconnect
                </LinkButton>
              )}
            </>
          )}
          {connection && (
            <AnimatePresence mode="wait">
              {confirmDisconnect ? (
                <motion.div key="confirm" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex w-full items-center gap-2">
                  <span className="flex-1 text-xs text-muted">Disconnect {def.name}?</span>
                  <Button variant="danger" size="sm" onClick={onDisconnect} loading={busy === "disconnect"}>
                    Yes
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDisconnect(false)}>
                    No
                  </Button>
                </motion.div>
              ) : (
                <motion.div key="btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="ml-auto">
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDisconnect(true)} disabled={!!busy || pending}>
                    <Unplug className="size-4" />
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>
      </div>
    </TiltCard>
  );
}

function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-60", checked ? "bg-brand-600" : "bg-slate-200")}
    >
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 600, damping: 32 }}
        className={cn("absolute top-1 size-5 rounded-full bg-white shadow", checked ? "right-1" : "left-1")}
      />
    </button>
  );
}

export function ConnectorsView({
  connectors,
  connections,
  configured,
  jobSources,
  jobSourceState,
  flash,
}: {
  connectors: ConnectorDefinition[];
  connections: ConnectionView[];
  configured: Record<ProviderId, boolean>;
  jobSources: { id: string; name: string; note: string }[];
  jobSourceState: Record<string, boolean>;
  flash: { ok: boolean; text: string } | null;
}) {
  const router = useRouter();
  const [toast, setToast] = useState(flash);
  const [sources, setSources] = useState(jobSourceState);
  const [savingSource, setSavingSource] = useState<string | null>(null);

  // remove ?connected / ?error from the URL after showing the toast
  useEffect(() => {
    if (flash) router.replace("/connectors", { scroll: false });
  }, [flash, router]);

  const connectedCount = connections.filter((c) => c.status === "connected").length;

  async function toggleSource(id: string, enabled: boolean) {
    setSources((s) => ({ ...s, [id]: enabled }));
    setSavingSource(id);
    const res = await setJobSource(id, enabled);
    setSavingSource(null);
    if (!res.ok) {
      setSources((s) => ({ ...s, [id]: !enabled }));
      setToast({ ok: false, text: res.error });
    }
  }

  return (
    <div>
      <AnimatePresence>{toast && <Toast ok={toast.ok} text={toast.text} onClose={() => setToast(null)} />}</AnimatePresence>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Connectors</h1>
          <p className="mt-1 text-muted">Connect once. JobPilot works with these for you, so you never have to open them.</p>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-2.5 shadow-sm">
          <div className="flex -space-x-1">
            {connectors.map((c) => {
              const on = connections.some((x) => x.provider === c.id && x.status === "connected");
              const B = BRAND[c.id];
              return (
                <motion.span
                  key={c.id}
                  animate={{ scale: on ? 1 : 0.85, opacity: on ? 1 : 0.35 }}
                  className={cn("grid size-7 place-items-center rounded-full bg-gradient-to-br text-white ring-2 ring-white", B.tile)}
                >
                  <B.icon className="size-3.5" />
                </motion.span>
              );
            })}
          </div>
          <span className="text-sm font-semibold">
            {connectedCount}/{connectors.length} connected
          </span>
        </div>
      </div>

      <motion.div variants={container} initial="hidden" animate="show" className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-4" style={{ perspective: 1200 }}>
        {connectors.map((def) => (
          <motion.div key={def.id} variants={item}>
            <ConnectorCard
              def={def}
              connection={connections.find((c) => c.provider === def.id)}
              configured={configured[def.id]}
              notify={(ok, text) => setToast({ ok, text })}
            />
          </motion.div>
        ))}
      </motion.div>

      <div className="mt-6 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm text-emerald-900">
        <Lock className="mt-0.5 size-4 shrink-0" />
        <p>
          Tokens and API keys are encrypted with AES-256 before they&apos;re stored, and never reach your browser. Disconnecting deletes them
          (and revokes Google access).
        </p>
      </div>

      {/* job sources */}
      <section className="mt-12">
        <h2 className="text-xl font-bold">Job sources</h2>
        <p className="mt-1 text-sm text-muted">
          Where JobPilot looks for jobs (Phase 3). No login needed: these use job-listing APIs, never your personal accounts.
        </p>
        <motion.ul variants={container} initial="hidden" animate="show" className="mt-5 grid gap-3 sm:grid-cols-2">
          {jobSources.map((s) => (
            <motion.li
              key={s.id}
              variants={item}
              className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-white px-5 py-4 shadow-sm"
            >
              <div>
                <p className="flex items-center gap-2 font-semibold">
                  {s.name}
                  {savingSource === s.id && <Loader2 className="size-3.5 animate-spin text-muted" />}
                </p>
                <p className="text-xs text-muted">{s.note}</p>
              </div>
              <Switch checked={sources[s.id] ?? true} onChange={(v) => toggleSource(s.id, v)} disabled={savingSource === s.id} />
            </motion.li>
          ))}
        </motion.ul>
      </section>

      <p className="mt-10 flex items-center gap-1.5 text-xs text-muted">
        <ExternalLink className="size-3.5" /> You can also remove JobPilot&apos;s access anytime from your Google or LinkedIn account settings.
      </p>
    </div>
  );
}
