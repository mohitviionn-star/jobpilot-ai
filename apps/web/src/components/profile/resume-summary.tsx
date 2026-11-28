"use client";

import { motion } from "motion/react";
import { Briefcase, GraduationCap, Sparkles } from "lucide-react";
import type { Resume } from "@jobpilot/shared";

/** A compact, animated "here's what we found" view of a parsed resume. */
export function ResumeSummary({ resume }: { resume: Resume }) {
  return (
    <div className="space-y-5">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <p className="text-xl font-bold">{resume.full_name}</p>
        {resume.headline && <p className="text-muted">{resume.headline}</p>}
      </motion.div>

      <div className="grid grid-cols-3 gap-3">
        {[
          { icon: Briefcase, label: "Roles", value: resume.experience.length },
          { icon: Sparkles, label: "Skills", value: resume.skills.length },
          { icon: GraduationCap, label: "Education", value: resume.education.length },
        ].map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + i * 0.08 }}
            className="rounded-xl border border-line bg-canvas p-3 text-center"
          >
            <s.icon className="mx-auto size-5 text-brand-500" />
            <p className="mt-1 text-2xl font-extrabold">{s.value}</p>
            <p className="text-xs text-muted">{s.label}</p>
          </motion.div>
        ))}
      </div>

      {resume.experience.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Recent experience</p>
          <ul className="space-y-2">
            {resume.experience.slice(0, 3).map((exp, i) => (
              <motion.li
                key={`${exp.company}-${i}`}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.3 + i * 0.08 }}
                className="flex items-center justify-between rounded-xl border border-line bg-white px-4 py-2.5 text-sm"
              >
                <span>
                  <span className="font-semibold">{exp.title}</span> · {exp.company}
                </span>
                <span className="text-xs text-muted">
                  {exp.start_date ?? ""}
                  {exp.end_date ? ` – ${exp.end_date}` : ""}
                </span>
              </motion.li>
            ))}
          </ul>
        </div>
      )}

      {resume.skills.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Skills</p>
          <div className="flex flex-wrap gap-1.5">
            {resume.skills.slice(0, 24).map((skill, i) => (
              <motion.span
                key={skill}
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.4 + i * 0.02 }}
                className="rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700"
              >
                {skill}
              </motion.span>
            ))}
            {resume.skills.length > 24 && <span className="px-2 py-1 text-xs text-muted">+{resume.skills.length - 24} more</span>}
          </div>
        </div>
      )}
    </div>
  );
}
