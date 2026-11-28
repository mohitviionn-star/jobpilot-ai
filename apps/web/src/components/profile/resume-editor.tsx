"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus, Trash2 } from "lucide-react";
import type { Experience, Resume } from "@jobpilot/shared";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { TagInput } from "@/components/ui/tag-input";
import { updateResumeData } from "@/lib/actions/profile";

const emptyExperience: Experience = { title: "", company: "", location: null, start_date: null, end_date: null, bullets: [] };

/** Edit the AI-extracted resume data. This is the "source of truth" every agent uses. */
export function ResumeEditor({ resumeId, initial }: { resumeId: string; initial: Resume }) {
  const [data, setData] = useState<Resume>(initial);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const set = <K extends keyof Resume>(key: K, value: Resume[K]) => setData((d) => ({ ...d, [key]: value }));
  const setExp = (i: number, patch: Partial<Experience>) =>
    set("experience", data.experience.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));

  async function save() {
    // drop empty bullet lines before saving
    const cleaned: Resume = {
      ...data,
      experience: data.experience.map((e) => ({ ...e, bullets: e.bullets.map((b) => b.trim()).filter(Boolean) })),
    };
    setData(cleaned);
    setSaving(true);
    setStatus(null);
    const res = await updateResumeData(resumeId, cleaned);
    setSaving(false);
    setStatus(res.ok ? { ok: true, text: "✓ Resume saved" } : { ok: false, text: res.error });
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-5">
        <div>
          <CardTitle>Overview</CardTitle>
          <CardDescription>Extracted by AI. Fix anything that&apos;s off.</CardDescription>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Full name">
            <Input value={data.full_name} onChange={(e) => set("full_name", e.target.value)} />
          </Field>
          <Field label="Headline">
            <Input value={data.headline ?? ""} onChange={(e) => set("headline", e.target.value || null)} />
          </Field>
        </div>
        <Field label="Summary">
          <Textarea rows={4} value={data.summary ?? ""} onChange={(e) => set("summary", e.target.value || null)} />
        </Field>
        <Field label="Skills">
          <TagInput value={data.skills} onChange={(v) => set("skills", v)} placeholder="Add a skill" />
        </Field>
      </Card>

      <Card className="space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Experience</CardTitle>
            <CardDescription>One bullet per line. Agents tailor these per job but never invent new ones.</CardDescription>
          </div>
          <Button variant="secondary" size="sm" onClick={() => set("experience", [{ ...emptyExperience }, ...data.experience])}>
            <Plus className="size-4" /> Add role
          </Button>
        </div>

        <AnimatePresence initial={false}>
          {data.experience.map((exp, i) => (
            <motion.div
              key={i}
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="space-y-4 rounded-2xl border border-line bg-canvas/60 p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Title">
                    <Input value={exp.title} onChange={(e) => setExp(i, { title: e.target.value })} />
                  </Field>
                  <Field label="Company">
                    <Input value={exp.company} onChange={(e) => setExp(i, { company: e.target.value })} />
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Location">
                    <Input value={exp.location ?? ""} onChange={(e) => setExp(i, { location: e.target.value || null })} />
                  </Field>
                  <Field label="Start">
                    <Input value={exp.start_date ?? ""} onChange={(e) => setExp(i, { start_date: e.target.value || null })} />
                  </Field>
                  <Field label="End">
                    <Input value={exp.end_date ?? ""} placeholder="Present" onChange={(e) => setExp(i, { end_date: e.target.value || null })} />
                  </Field>
                </div>
                <Field label="Bullets">
                  <Textarea
                    rows={Math.max(3, exp.bullets.length + 1)}
                    value={exp.bullets.join("\n")}
                    onChange={(e) => setExp(i, { bullets: e.target.value.split("\n") })}
                  />
                </Field>
                <div className="flex justify-end">
                  <Button variant="ghost" size="sm" onClick={() => set("experience", data.experience.filter((_, idx) => idx !== i))}>
                    <Trash2 className="size-4" /> Remove
                  </Button>
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </Card>

      <div className="sticky bottom-4 z-10 flex items-center justify-end gap-3 rounded-2xl border border-line bg-white/90 p-3 shadow-lg backdrop-blur">
        <AnimatePresence>
          {status && (
            <motion.span
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className={status.ok ? "text-sm font-medium text-emerald-600" : "text-sm text-rose-600"}
            >
              {status.text}
            </motion.span>
          )}
        </AnimatePresence>
        <Button loading={saving} onClick={save}>
          Save resume
        </Button>
      </div>
    </div>
  );
}
