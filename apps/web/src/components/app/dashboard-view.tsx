"use client";

import Link from "next/link";
import { motion, type Variants } from "motion/react";
import { ArrowRight, Bot, Briefcase, CheckCircle2, Circle, FileText, Mail, MapPin, Plug, Rocket, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/card";
import { TiltCard } from "@/components/ui/tilt-card";
import { useIsClient } from "@/components/ui/local-time";
import type { PreferencesRow, ProfileRow, ResumeRow } from "@/lib/types";

const container: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.08 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] } },
};

/** Depends on the viewer's local clock, so it's only computed in the browser (see useIsClient). */
function greeting(isClient: boolean) {
  if (!isClient) return "Welcome back";
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function StrengthRing({ value }: { value: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-28 place-items-center">
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(255 255 255 / 0.15)" strokeWidth="9" />
        <motion.circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="#34d399"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value / 100) }}
          transition={{ duration: 1.4, ease: "easeOut", delay: 0.3 }}
        />
      </svg>
      <span className="text-2xl font-extrabold">{value}%</span>
    </div>
  );
}

const ROADMAP = [
  { phase: "Live", icon: Plug, title: "Connect LinkedIn, Gmail & Apollo", text: "Ready now: open Connectors in the sidebar." },
  { phase: "P2", icon: Bot, title: "AI Copilot & LinkedIn posts", text: "Write posts in your own voice and publish from here." },
  { phase: "Live", icon: Briefcase, title: "Best-matching jobs", text: "Ready now: open Jobs and hit “Find new matches”." },
  { phase: "P5", icon: Mail, title: "Daily drafts in Gmail", text: "Personalised emails to decision makers, resume attached." },
];

export function DashboardView({
  profile,
  preferences,
  resume,
  connectedProviders = [],
}: {
  profile: ProfileRow;
  preferences: PreferencesRow | null;
  resume: ResumeRow | null;
  connectedProviders?: string[];
}) {
  const checks = [
    { label: "Basic profile", done: !!profile.full_name && profile.target_roles.length > 0 },
    { label: "Job priorities", done: !!preferences },
    { label: "Resume parsed", done: resume?.parse_status === "parsed" },
    { label: "Headline", done: !!profile.headline },
    { label: "Gmail connected", done: connectedProviders.includes("gmail") },
    { label: "LinkedIn connected", done: connectedProviders.includes("linkedin") },
    { label: "Apollo connected", done: connectedProviders.includes("apollo") },
  ];
  const strength = Math.round((checks.filter((c) => c.done).length / checks.length) * 100);
  const firstName = profile.full_name?.split(" ")[0] ?? "pilot";
  const isClient = useIsClient();
  const parsed = resume?.parsed_json;

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-6">
      <motion.div variants={item}>
        <p className="text-sm font-medium text-muted">{greeting(isClient)},</p>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{firstName} 👋</h1>
      </motion.div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* hero card */}
        <motion.div variants={item} className="lg:col-span-2">
          <TiltCard max={6} className="h-full">
            <div className="relative h-full overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 via-brand-800 to-violet-900 p-7 text-white shadow-2xl shadow-brand-900/25">
              <div className="bg-grid absolute inset-0 opacity-60" />
              <motion.div
                className="absolute -top-20 -right-10 size-64 rounded-full bg-violet-500/40 blur-3xl"
                animate={{ scale: [1, 1.2, 1] }}
                transition={{ duration: 8, repeat: Infinity }}
              />
              <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center" style={{ transform: "translateZ(40px)" }}>
                <StrengthRing value={strength} />
                <div className="flex-1">
                  <Badge tone="accent" className="bg-emerald-400/15 text-emerald-200 ring-emerald-300/30">
                    <Sparkles className="size-3" /> Profile strength
                  </Badge>
                  <h2 className="mt-2 text-2xl font-bold">Your autopilot is being assembled</h2>
                  <p className="mt-1 text-sm text-brand-100/80">
                    Phase 0 is done: your profile and resume are ready. Next, connect your accounts so the agents can go to work.
                  </p>
                  <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
                    {checks.map((c) => (
                      <li key={c.label} className="flex items-center gap-1.5">
                        {c.done ? <CheckCircle2 className="size-4 text-emerald-300" /> : <Circle className="size-4 text-white/30" />}
                        <span className={c.done ? "" : "text-white/50"}>{c.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </TiltCard>
        </motion.div>

        {/* resume card */}
        <motion.div variants={item}>
          <TiltCard max={8} className="h-full">
            <div className="flex h-full flex-col rounded-3xl border border-line bg-white p-6 shadow-xl shadow-slate-900/5">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-600">
                  <FileText className="size-5" />
                </span>
                <Badge tone={resume?.parse_status === "parsed" ? "accent" : "amber"}>
                  {resume?.parse_status === "parsed" ? "Master resume" : "Missing"}
                </Badge>
              </div>
              <p className="mt-4 truncate font-bold">{resume?.file_name ?? "No resume yet"}</p>
              {parsed && (
                <p className="mt-1 text-sm text-muted">
                  {parsed.experience.length} roles · {parsed.skills.length} skills · {parsed.education.length} education
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-1.5">
                {parsed?.skills.slice(0, 6).map((s) => (
                  <span key={s} className="rounded-lg bg-canvas px-2 py-1 text-xs font-medium text-muted">
                    {s}
                  </span>
                ))}
              </div>
              <Link href="/profile?tab=resume" className="group mt-auto flex items-center gap-1 pt-6 text-sm font-semibold text-brand-600">
                Review & edit <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
          </TiltCard>
        </motion.div>
      </div>

      {/* priorities */}
      <motion.div variants={item} className="rounded-3xl border border-line bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h3 className="font-bold">Your job priorities</h3>
          <Link href="/profile?tab=preferences" className="text-sm font-semibold text-brand-600 hover:underline">
            Edit
          </Link>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {profile.target_roles.map((r) => (
            <Badge key={r}>{r}</Badge>
          ))}
          {preferences?.work_modes.map((m, i) => (
            <Badge key={m} tone="accent">
              #{i + 1} {m}
            </Badge>
          ))}
          {preferences?.locations.map((l) => (
            <Badge key={l} tone="slate">
              <MapPin className="size-3" /> {l}
            </Badge>
          ))}
        </div>
      </motion.div>

      {/* roadmap */}
      <motion.div variants={item}>
        <h3 className="mb-4 flex items-center gap-2 font-bold">
          <Rocket className="size-4 text-brand-600" /> Coming to your autopilot
        </h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ROADMAP.map((r, i) => (
            <motion.div key={r.title} variants={item} custom={i}>
              <TiltCard max={12} className="h-full">
                <div className="h-full rounded-2xl border border-line bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <r.icon className="size-6 text-brand-500" />
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{r.phase}</span>
                  </div>
                  <p className="mt-4 font-semibold">{r.title}</p>
                  <p className="mt-1 text-sm text-muted">{r.text}</p>
                </div>
              </TiltCard>
            </motion.div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}
