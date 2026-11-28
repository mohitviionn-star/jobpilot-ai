"use client";

import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { Briefcase, Check, FileText, Mail, Paperclip } from "lucide-react";

/**
 * A 3D "scene" of three floating cards (match → resume → email draft).
 * The scene is tilted in perspective, and follows the mouse for a parallax feel.
 * Each card sits at a different depth (translateZ), so they move at different speeds.
 */
export function Hero3D() {
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-14, 14]), { stiffness: 80, damping: 18 });
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [28, 12]), { stiffness: 80, damping: 18 });

  return (
    <div
      className="relative mx-auto h-[25rem] w-full max-w-4xl sm:h-[28rem]"
      style={{ perspective: 1400 }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width - 0.5);
        my.set((e.clientY - r.top) / r.height - 0.5);
      }}
      onMouseLeave={() => {
        mx.set(0);
        my.set(0);
      }}
    >
      <motion.div
        className="absolute inset-0"
        style={{ rotateX, rotateY, rotateZ: -6, transformStyle: "preserve-3d" }}
        initial={{ opacity: 0, y: 60 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* glowing floor */}
        <div
          className="absolute top-1/2 left-1/2 h-72 w-[38rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-500/30 blur-3xl"
          style={{ transform: "translateZ(-120px)" }}
        />

        {/* card 1: job match */}
        <motion.div
          className="absolute top-8 left-[4%] w-64 rounded-2xl border border-white/15 bg-white/10 p-4 text-left shadow-2xl shadow-black/40 backdrop-blur-xl sm:left-[8%]"
          style={{ translateZ: 40 }}
          animate={{ y: [0, -14, 0] }}
          transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        >
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500">
              <Briefcase className="size-5" />
            </span>
            <div>
              <p className="text-sm font-bold">Senior Frontend Engineer</p>
              <p className="text-xs text-brand-200/70">Remote · Full-time</p>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between text-xs">
            <span className="text-brand-200/70">Match score</span>
            <span className="font-bold text-emerald-300">94%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-brand-400"
              initial={{ width: 0 }}
              animate={{ width: "94%" }}
              transition={{ duration: 1.5, delay: 1.2 }}
            />
          </div>
        </motion.div>

        {/* card 2: tailored resume */}
        <motion.div
          className="absolute top-24 left-1/2 w-60 -translate-x-1/2 rounded-2xl border border-white/15 bg-white p-4 text-left text-ink shadow-2xl shadow-black/50"
          style={{ translateZ: 110 }}
          animate={{ y: [0, -20, 0] }}
          transition={{ duration: 7, repeat: Infinity, ease: "easeInOut", delay: 0.6 }}
        >
          <div className="flex items-center gap-2 text-xs font-bold text-brand-700">
            <FileText className="size-4" /> resume_tailored.pdf
          </div>
          <div className="mt-3 space-y-1.5">
            {[90, 70, 82, 60, 75].map((w, i) => (
              <motion.div
                key={i}
                className="h-1.5 rounded-full"
                style={{ width: `${w}%` }}
                animate={{ backgroundColor: i % 2 ? ["#e2e8f0", "#c7d2fe", "#e2e8f0"] : ["#e2e8f0", "#a7f3d0", "#e2e8f0"] }}
                transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.3 }}
              />
            ))}
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600">
            <Check className="size-3.5" strokeWidth={3} /> ATS keywords 58% → 91%
          </div>
        </motion.div>

        {/* card 3: gmail draft */}
        <motion.div
          className="absolute top-14 right-[4%] w-64 rounded-2xl border border-white/15 bg-white/10 p-4 text-left shadow-2xl shadow-black/40 backdrop-blur-xl sm:right-[8%]"
          style={{ translateZ: 70 }}
          animate={{ y: [0, -12, 0] }}
          transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut", delay: 1.1 }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-brand-200/80">
            <Mail className="size-4 text-rose-300" /> Gmail · Draft
          </div>
          <p className="mt-2 text-sm font-bold">To: Head of Engineering</p>
          <p className="mt-1 text-xs leading-relaxed text-brand-100/70">
            Hi Priya, I saw your team just shipped the new payments API. I&apos;ve spent 4 years building…
          </p>
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1 text-[11px]">
            <Paperclip className="size-3" /> resume_tailored.pdf
          </div>
        </motion.div>

        {/* connecting dots */}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <motion.span
            key={i}
            className="absolute size-1.5 rounded-full bg-emerald-300"
            style={{ top: "55%", left: "30%", translateZ: 60 }}
            animate={{ left: ["30%", "70%"], top: ["55%", "40%"], opacity: [0, 1, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.4, ease: "easeInOut" }}
          />
        ))}
      </motion.div>
    </div>
  );
}
