"use client";

import { motion } from "motion/react";

/**
 * A "template" re-mounts on every navigation (unlike a layout),
 * so this gives each auth page a smooth entrance animation.
 */
export default function AuthTemplate({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      className="flex w-full justify-center"
      initial={{ opacity: 0, x: 24, filter: "blur(4px)" }}
      animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
