"use client";

import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";

/** Placeholder for features arriving in later phases, with a floating 3D icon. */
export function ComingSoon({
  icon: Icon,
  phase,
  title,
  description,
  bullets,
}: {
  icon: LucideIcon;
  phase: string;
  title: string;
  description: string;
  bullets: string[];
}) {
  return (
    <div className="mx-auto max-w-2xl py-10 text-center">
      <div className="mx-auto size-36" style={{ perspective: 600 }}>
        <motion.div
          animate={{ rotateY: [0, 18, 0, -18, 0], rotateX: [8, 0, -8, 0, 8], y: [0, -10, 0] }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
          style={{ transformStyle: "preserve-3d" }}
          className="relative grid size-36 place-items-center rounded-[2rem] bg-gradient-to-br from-brand-500 to-violet-600 shadow-2xl shadow-brand-600/40"
        >
          <Icon className="size-16 text-white" style={{ transform: "translateZ(30px)" }} />
        </motion.div>
      </div>
      <span className="mt-8 inline-block rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">Coming in {phase}</span>
      <h1 className="mt-3 text-3xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-2 text-muted">{description}</p>
      <ul className="mx-auto mt-8 max-w-md space-y-2 text-left">
        {bullets.map((b, i) => (
          <motion.li
            key={b}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 + i * 0.1 }}
            className="rounded-xl border border-line bg-white px-4 py-3 text-sm shadow-sm"
          >
            {b}
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
