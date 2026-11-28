"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SENIORITY_LEVELS, type Basics } from "@jobpilot/shared";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { TagInput } from "@/components/ui/tag-input";
import { saveBasics } from "@/lib/actions/profile";
import type { ProfileRow } from "@/lib/types";

const ROLE_SUGGESTIONS = ["Software Engineer", "Frontend Developer", "Backend Developer", "Product Manager", "Data Analyst", "UI/UX Designer", "DevOps Engineer"];

export function BasicsForm({
  profile,
  submitLabel = "Save",
  onSaved,
}: {
  profile: ProfileRow;
  submitLabel?: string;
  onSaved?: () => void;
}) {
  const [form, setForm] = useState<Basics>({
    full_name: profile.full_name ?? "",
    headline: profile.headline ?? "",
    location: profile.location ?? "",
    timezone:
      profile.timezone ||
      (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "Asia/Kolkata"),
    years_experience: profile.years_experience ?? 0,
    seniority: (profile.seniority as Basics["seniority"]) ?? "mid",
    target_roles: profile.target_roles ?? [],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const set = <K extends keyof Basics>(key: K, value: Basics[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await saveBasics(form);
    setSaving(false);
    if (!res.ok) return setError(res.error);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    onSaved?.();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name" htmlFor="full_name">
          <Input id="full_name" required value={form.full_name} onChange={(e) => set("full_name", e.target.value)} />
        </Field>
        <Field label="Current location" htmlFor="location" hint="City, country">
          <Input id="location" placeholder="Bengaluru, India" value={form.location} onChange={(e) => set("location", e.target.value)} />
        </Field>
      </div>

      <Field label="Professional headline" htmlFor="headline" hint="We'll auto-fill this from your resume if left empty">
        <Input
          id="headline"
          placeholder="Full-stack engineer building fintech products"
          value={form.headline}
          onChange={(e) => set("headline", e.target.value)}
        />
      </Field>

      <Field label="Roles you're targeting" hint="Press Enter after each role">
        <TagInput
          value={form.target_roles}
          onChange={(v) => set("target_roles", v)}
          placeholder="e.g. Senior Frontend Engineer"
          suggestions={ROLE_SUGGESTIONS}
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Seniority" htmlFor="seniority">
          <Select id="seniority" value={form.seniority} onChange={(e) => set("seniority", e.target.value as Basics["seniority"])}>
            {SENIORITY_LEVELS.map((s) => (
              <option key={s} value={s}>
                {s[0].toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Years of experience" htmlFor="years">
          <Input
            id="years"
            type="number"
            min={0}
            max={60}
            step={0.5}
            value={form.years_experience}
            onChange={(e) => set("years_experience", Number(e.target.value))}
          />
        </Field>
        <Field label="Timezone" htmlFor="tz" hint="Used to schedule your daily run">
          <Input id="tz" value={form.timezone} onChange={(e) => set("timezone", e.target.value)} />
        </Field>
      </div>

      <AnimatePresence>
        {error && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="flex items-center justify-end gap-3">
        <AnimatePresence>
          {saved && (
            <motion.span initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="text-sm font-medium text-emerald-600">
              ✓ Saved
            </motion.span>
          )}
        </AnimatePresence>
        <Button type="submit" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
