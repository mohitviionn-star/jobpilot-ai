"use client";

import Link from "next/link";
import { motion, type Variants } from "motion/react";
import {
  ArrowRight,
  Building2,
  FileText,
  Inbox,
  PenLine,
  Mail,
  Radar,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
} from "lucide-react";
import { Hero3D } from "./hero-3d";
import { TiltCard } from "@/components/ui/tilt-card";

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.12 } },
};
const item: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } },
};

const STEPS = [
  { icon: Radar, title: "Find", text: "Scans job boards and company career pages for roles that fit your profile and priorities." },
  { icon: Building2, title: "Research", text: "An AI agent studies each company: product, news, culture and the team behind the role." },
  { icon: FileText, title: "Tailor", text: "Rewrites your resume for each job description, using only your real experience, and exports a PDF." },
  { icon: Users, title: "Reach", text: "Finds 3 hiring decision makers and their verified emails through your Apollo account." },
  { icon: Mail, title: "Draft", text: "Writes a personal email for each and saves it in your Gmail with your resume attached." },
];

const FEATURES = [
  { icon: SlidersHorizontal, title: "Your priorities first", text: "Remote, hybrid or onsite, plus location, salary and company size, ranked the way you want." },
  { icon: PenLine, title: "Posts in your voice", text: "Learns from your past LinkedIn posts and writes new ones that sound like you." },
  { icon: Inbox, title: "Daily drafts", text: "Wake up to N ready-to-send emails in Gmail. Review, tweak, send." },
  { icon: ShieldCheck, title: "You stay in control", text: "Nothing is sent or posted without your click. Your data stays private and encrypted." },
];

export function Landing({ loggedIn }: { loggedIn: boolean }) {
  return (
    <main className="relative overflow-hidden">
      {/* background */}
      <motion.div
        className="absolute -top-40 left-1/2 size-[42rem] -translate-x-1/2 rounded-full bg-brand-600/30 blur-3xl"
        animate={{ scale: [1, 1.1, 1], opacity: [0.6, 0.9, 0.6] }}
        transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
      />
      <div className="bg-grid absolute inset-0" />

      {/* hero */}
      <motion.section
        variants={container}
        initial="hidden"
        animate="show"
        className="relative z-10 mx-auto max-w-4xl px-6 pt-16 pb-24 text-center sm:pt-24"
      >
        <motion.span
          variants={item}
          className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-sm text-brand-100 backdrop-blur"
        >
          <Sparkles className="size-4 text-emerald-300" /> AI agents that job-hunt for you
        </motion.span>
        <motion.h1 variants={item} className="mt-6 text-5xl leading-[1.05] font-extrabold tracking-tight sm:text-7xl">
          Your job search,
          <br />
          on <span className="text-gradient">autopilot</span>.
        </motion.h1>
        <motion.p variants={item} className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-brand-200/80">
          Connect LinkedIn, Gmail and Apollo once. Every morning JobPilot finds your best-matching jobs, tailors your
          resume, finds the people who hire, and leaves personalised emails waiting in your Gmail drafts.
        </motion.p>
        <motion.div variants={item} className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
            <Link
              href={loggedIn ? "/dashboard" : "/signup"}
              className="group inline-flex h-13 items-center gap-2 rounded-2xl bg-white px-7 font-bold text-brand-900 shadow-2xl shadow-brand-500/30"
            >
              {loggedIn ? "Go to dashboard" : "Start free"}
              <ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
            </Link>
          </motion.div>
          <a
            href="#how"
            className="inline-flex h-13 items-center rounded-2xl border border-white/15 px-7 font-semibold text-brand-100 hover:bg-white/5"
          >
            See how it works
          </a>
        </motion.div>
      </motion.section>

      {/* 3D product preview */}
      <section className="relative z-10 -mt-10 px-6 pb-16">
        <Hero3D />
      </section>

      {/* how it works */}
      <section id="how" className="relative z-10 mx-auto max-w-6xl px-6 pb-24">
        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          className="text-center text-3xl font-extrabold tracking-tight sm:text-4xl"
        >
          One agent crew per job. Five steps. Zero tabs.
        </motion.h2>
        <motion.ol
          variants={container}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: "-80px" }}
          className="mt-14 grid gap-4 md:grid-cols-5"
        >
          {STEPS.map((s, i) => (
            <motion.li
              key={s.title}
              variants={item}
              whileHover={{ y: -6 }}
              className="relative rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur"
            >
              <span className="text-xs font-bold text-brand-300">0{i + 1}</span>
              <s.icon className="mt-3 size-7 text-emerald-300" />
              <h3 className="mt-3 text-lg font-bold">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-brand-200/70">{s.text}</p>
            </motion.li>
          ))}
        </motion.ol>
      </section>

      {/* features */}
      <section className="relative z-10 mx-auto max-w-6xl px-6 pb-28">
        <motion.div
          variants={container}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: "-80px" }}
          className="grid gap-4 sm:grid-cols-2"
        >
          {FEATURES.map((f) => (
            <motion.div key={f.title} variants={item}>
              <TiltCard max={8} className="h-full">
                <div className="flex h-full gap-4 rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.07] to-white/[0.02] p-6">
                  <span
                    className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-500/20"
                    style={{ transform: "translateZ(30px)" }}
                  >
                    <f.icon className="size-5 text-brand-200" />
                  </span>
                  <div style={{ transform: "translateZ(20px)" }}>
                    <h3 className="font-bold">{f.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-brand-200/70">{f.text}</p>
                  </div>
                </div>
              </TiltCard>
            </motion.div>
          ))}
        </motion.div>
      </section>

      <footer className="relative z-10 border-t border-white/10 py-8 text-center text-sm text-brand-200/50">
        Â© {new Date().getFullYear()} JobPilot AI
      </footer>
    </main>
  );
}
