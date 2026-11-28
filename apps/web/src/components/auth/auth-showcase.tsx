"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Building2, Check, FileText, Mail, MapPin, Search, ShieldCheck, Sparkles, Users } from "lucide-react";

/**
 * Left side of the login/signup screens: a looping, animated preview of what
 * JobPilot does for you every morning. Purely visual: no real data.
 */

const DEMO_JOBS = [
  { role: "Senior Frontend Engineer", company: "Fintech startup", mode: "Remote", score: 94, hue: "from-sky-400 to-indigo-500" },
  { role: "Product Designer", company: "SaaS scale-up", mode: "Hybrid · Bengaluru", score: 89, hue: "from-fuchsia-400 to-violet-500" },
  { role: "Data Analyst", company: "E-commerce company", mode: "Remote", score: 91, hue: "from-emerald-400 to-teal-500" },
  { role: "Backend Engineer (Go)", company: "Logistics platform", mode: "Hybrid · Pune", score: 87, hue: "from-amber-400 to-orange-500" },
];

const STEPS = [
  { icon: Building2, label: "Company researched" },
  { icon: FileText, label: "Resume tailored to the JD" },
  { icon: Users, label: "3 decision makers found" },
  { icon: Mail, label: "Email drafted in your Gmail" },
];

const ROTATING_WORDS = ["sleep", "commute", "focus", "live"];

const STEP_MS = 900;
const CARD_MS = STEP_MS * (STEPS.length + 2);

function MatchRing({ score }: { score: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-14 place-items-center">
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r={r} fill="none" stroke="rgb(255 255 255 / 0.12)" strokeWidth="4" />
        <motion.circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="url(#ring)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - score / 100) }}
          transition={{ duration: 1.1, ease: "easeOut", delay: 0.2 }}
        />
        <defs>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#818cf8" />
          </linearGradient>
        </defs>
      </svg>
      <span className="text-sm font-bold text-white">{score}%</span>
    </div>
  );
}

function RotatingWord() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % ROTATING_WORDS.length), 2200);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="relative inline-grid overflow-hidden align-bottom">
      <AnimatePresence mode="popLayout">
        <motion.span
          key={ROTATING_WORDS[i]}
          initial={{ y: "100%", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "-100%", opacity: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 26 }}
          className="text-gradient"
        >
          {ROTATING_WORDS[i]}.
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export function AuthShowcase() {
  const [jobIdx, setJobIdx] = useState(0);
  const [stepsDone, setStepsDone] = useState(0);
  const [drafts, setDrafts] = useState(0);

  // Drive the loop: tick steps one by one, then move to the next job card
  useEffect(() => {
    setStepsDone(0);
    const timers = STEPS.map((_, s) => setTimeout(() => setStepsDone(s + 1), STEP_MS * (s + 1)));
    const done = setTimeout(() => setDrafts((d) => d + 3), STEP_MS * STEPS.length);
    const next = setTimeout(() => setJobIdx((j) => (j + 1) % DEMO_JOBS.length), CARD_MS);
    return () => [...timers, done, next].forEach(clearTimeout);
  }, [jobIdx]);

  const job = DEMO_JOBS[jobIdx];

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-brand-950 p-10 text-white xl:p-14">
      {/* animated background orbs */}
      <motion.div
        className="absolute -top-32 -left-24 size-96 rounded-full bg-brand-600/40 blur-3xl"
        animate={{ x: [0, 60, 0], y: [0, 40, 0] }}
        transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute -right-24 bottom-0 size-[28rem] rounded-full bg-violet-600/30 blur-3xl"
        animate={{ x: [0, -50, 0], y: [0, -60, 0] }}
        transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute top-1/2 left-1/3 size-72 rounded-full bg-emerald-500/20 blur-3xl"
        animate={{ scale: [1, 1.25, 1] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
      />
      <div className="bg-grid absolute inset-0" />

      <div className="relative z-10 flex flex-1 flex-col">
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="max-w-lg text-4xl leading-[1.15] font-extrabold tracking-tight xl:text-5xl"
        >
          Land your next role
          <br />
          while you <RotatingWord />
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.15 }}
          className="mt-4 max-w-md text-base leading-relaxed text-brand-200/80"
        >
          JobPilot finds jobs that fit you, tailors your resume, finds the people who hire, and drafts the email.
          You just hit send.
        </motion.p>

        {/* live autopilot card */}
        <div className="relative mt-10 max-w-md flex-1">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.3 }}
            className="mb-4 flex items-center justify-between text-xs font-medium text-brand-200/70"
          >
            <span className="flex items-center gap-2">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
              </span>
              Autopilot running
            </span>
            <span className="flex items-center gap-1.5">
              <Search className="size-3.5" /> scanning job boards
            </span>
          </motion.div>

          <AnimatePresence mode="wait">
            <motion.div
              key={jobIdx}
              style={{ transformPerspective: 1000 }}
              initial={{ opacity: 0, x: 60, rotateY: -35, rotateZ: 2 }}
              animate={{ opacity: 1, x: 0, rotateY: 0, rotateZ: 0 }}
              exit={{ opacity: 0, x: -60, rotateY: 35, rotateZ: -2 }}
              transition={{ type: "spring", stiffness: 200, damping: 24 }}
              className="rounded-2xl border border-white/10 bg-white/[0.07] p-5 shadow-2xl shadow-black/30 backdrop-blur-xl"
            >
              <div className="flex items-start gap-4">
                <div className={`grid size-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${job.hue} font-bold`}>
                  {job.company[0]}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{job.role}</p>
                  <p className="text-sm text-brand-200/70">{job.company}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-brand-200/60">
                    <MapPin className="size-3" /> {job.mode}
                  </p>
                </div>
                <MatchRing score={job.score} />
              </div>

              <ul className="mt-5 space-y-2.5">
                {STEPS.map((step, s) => {
                  const done = s < stepsDone;
                  const Icon = step.icon;
                  return (
                    <li key={step.label} className="flex items-center gap-3 text-sm">
                      <motion.span
                        animate={{
                          backgroundColor: done ? "rgb(16 185 129)" : "rgb(255 255 255 / 0.08)",
                          scale: done ? [1, 1.25, 1] : 1,
                        }}
                        transition={{ duration: 0.35 }}
                        className="grid size-6 place-items-center rounded-full"
                      >
                        {done ? <Check className="size-3.5" strokeWidth={3} /> : <Icon className="size-3.5 text-brand-200/60" />}
                      </motion.span>
                      <motion.span animate={{ opacity: done ? 1 : 0.45 }}>{step.label}</motion.span>
                      {s === stepsDone && (
                        <motion.span
                          className="ml-auto h-1 w-12 overflow-hidden rounded-full bg-white/10"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                        >
                          <motion.span
                            className="block h-full w-1/2 rounded-full bg-brand-400"
                            animate={{ x: ["-100%", "200%"] }}
                            transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut" }}
                          />
                        </motion.span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </motion.div>
          </AnimatePresence>

          {/* drafts counter */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
            className="mt-4 flex items-center gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3"
          >
            <Sparkles className="size-5 text-emerald-300" />
            <span className="text-sm text-emerald-100">Drafts ready in Gmail this morning</span>
            <AnimatePresence mode="popLayout">
              <motion.span
                key={drafts}
                initial={{ y: 12, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -12, opacity: 0 }}
                className="ml-auto text-xl font-extrabold text-emerald-300 tabular-nums"
              >
                {drafts}
              </motion.span>
            </AnimatePresence>
          </motion.div>
        </div>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.9 }}
          className="relative mt-8 flex items-center gap-2 text-xs text-brand-200/60"
        >
          <ShieldCheck className="size-4" /> You stay in control: JobPilot drafts, it never sends without you.
        </motion.p>
      </div>
    </div>
  );
}
