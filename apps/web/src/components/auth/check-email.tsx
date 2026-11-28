"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { MailCheck, Send } from "lucide-react";

export function CheckEmail({ email, magic }: { email?: string; magic?: boolean }) {
  return (
    <div className="w-full max-w-md text-center">
      <div className="relative mx-auto mb-8 size-28">
        <motion.div
          className="absolute inset-0 rounded-full bg-brand-100"
          animate={{ scale: [1, 1.15, 1], opacity: [0.8, 0.4, 0.8] }}
          transition={{ duration: 2.5, repeat: Infinity }}
        />
        <motion.div
          initial={{ scale: 0, rotate: -20 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.1 }}
          className="relative grid size-28 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-violet-600 shadow-xl shadow-brand-600/30"
        >
          <MailCheck className="size-12 text-white" />
        </motion.div>
        {/* paper plane flying off */}
        <motion.div
          className="absolute -top-2 -right-4 text-accent-500"
          initial={{ x: -30, y: 30, opacity: 0, rotate: 0 }}
          animate={{ x: [-30, 10, 60], y: [30, -10, -50], opacity: [0, 1, 0], rotate: [0, 10, 20] }}
          transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 0.8, ease: "easeOut" }}
        >
          <Send className="size-7" />
        </motion.div>
      </div>

      <motion.h2
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25 }}
        className="text-3xl font-extrabold tracking-tight"
      >
        Check your inbox
      </motion.h2>
      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35 }}
        className="mt-3 text-muted"
      >
        We sent a {magic ? "sign-in" : "confirmation"} link to{" "}
        <span className="font-semibold text-ink">{email ?? "your email"}</span>.
        <br />
        Click it to {magic ? "log in" : "activate your account and start onboarding"}.
      </motion.p>
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.6 }}
        className="mt-8 text-sm text-muted"
      >
        Didn&apos;t get it? Check spam, or{" "}
        <Link href={magic ? "/login" : "/signup"} className="font-semibold text-brand-600 hover:underline">
          try again
        </Link>
        .
      </motion.p>
    </div>
  );
}
