"use client";

import { useState } from "react";
import { AnimatePresence, motion, Reorder } from "motion/react";
import { Building, GripVertical, Home, Laptop } from "lucide-react";
import { COMPANY_SIZES, WORK_MODES, type Preferences, type WorkMode } from "@jobpilot/shared";
import { Button } from "@/components/ui/button";
import { Field, Input, Label, Select } from "@/components/ui/field";
import { TagInput } from "@/components/ui/tag-input";
import { savePreferences } from "@/lib/actions/profile";
import type { PreferencesRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const MODE_META: Record<WorkMode, { label: string; icon: typeof Home; text: string }> = {
  remote: { label: "Remote", icon: Laptop, text: "Work from anywhere" },
  hybrid: { label: "Hybrid", icon: Home, text: "Mix of home & office" },
  onsite: { label: "Onsite", icon: Building, text: "In the office" },
};

const SIZE_LABEL: Record<(typeof COMPANY_SIZES)[number], string> = {
  startup: "Startup (1–50)",
  small: "Small (51–200)",
  mid: "Mid (201–1k)",
  large: "Large (1k–10k)",
  enterprise: "Enterprise (10k+)",
};

export function PreferencesForm({
  preferences,
  submitLabel = "Save",
  onSaved,
}: {
  preferences: PreferencesRow | null;
  submitLabel?: string;
  onSaved?: () => void;
}) {
  const [form, setForm] = useState<Preferences>({
    work_modes: preferences?.work_modes?.length ? preferences.work_modes : ["remote", "hybrid"],
    locations: preferences?.locations ?? [],
    min_salary: preferences?.min_salary ?? null,
    currency: preferences?.currency ?? "INR",
    company_sizes: (preferences?.company_sizes as Preferences["company_sizes"]) ?? [],
    industries: preferences?.industries ?? [],
    excluded_companies: preferences?.excluded_companies ?? [],
    visa_required: preferences?.visa_required ?? false,
    notice_period_days: preferences?.notice_period_days ?? null,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const set = <K extends keyof Preferences>(key: K, value: Preferences[K]) => setForm((f) => ({ ...f, [key]: value }));

  const toggleMode = (mode: WorkMode) =>
    set("work_modes", form.work_modes.includes(mode) ? form.work_modes.filter((m) => m !== mode) : [...form.work_modes, mode]);

  const toggleSize = (size: (typeof COMPANY_SIZES)[number]) =>
    set("company_sizes", form.company_sizes.includes(size) ? form.company_sizes.filter((s) => s !== size) : [...form.company_sizes, size]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await savePreferences(form);
    setSaving(false);
    if (!res.ok) return setError(res.error);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    onSaved?.();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {/* work modes: pick + drag to rank */}
      <div>
        <Label>Work mode</Label>
        <p className="-mt-1 mb-3 text-xs text-muted">Select the ones you&apos;re open to, then drag to rank them. #1 = top priority.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {WORK_MODES.map((mode) => {
            const active = form.work_modes.includes(mode);
            const Icon = MODE_META[mode].icon;
            return (
              <motion.button
                key={mode}
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => toggleMode(mode)}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-4 text-left transition-colors",
                  active ? "border-brand-500 bg-brand-50" : "border-line bg-white hover:border-brand-200",
                )}
              >
                <span className={cn("grid size-10 place-items-center rounded-xl", active ? "bg-brand-600 text-white" : "bg-slate-100 text-muted")}>
                  <Icon className="size-5" />
                </span>
                <span>
                  <span className="block font-semibold">{MODE_META[mode].label}</span>
                  <span className="block text-xs text-muted">{MODE_META[mode].text}</span>
                </span>
              </motion.button>
            );
          })}
        </div>

        <AnimatePresence>
          {form.work_modes.length > 1 && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <p className="mt-4 mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Your priority order</p>
              <Reorder.Group axis="y" values={form.work_modes} onReorder={(v) => set("work_modes", v)} className="space-y-2">
                {form.work_modes.map((mode, i) => (
                  <Reorder.Item
                    key={mode}
                    value={mode}
                    whileDrag={{ scale: 1.03, boxShadow: "0 10px 30px rgb(79 70 229 / 0.2)" }}
                    className="flex cursor-grab items-center gap-3 rounded-xl border border-line bg-white px-4 py-2.5 active:cursor-grabbing"
                  >
                    <GripVertical className="size-4 text-slate-400" />
                    <span className="grid size-6 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
                    <span className="text-sm font-medium">{MODE_META[mode].label}</span>
                  </Reorder.Item>
                ))}
              </Reorder.Group>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Field label="Preferred locations" hint="For hybrid/onsite roles. Press Enter after each.">
        <TagInput value={form.locations} onChange={(v) => set("locations", v)} placeholder="e.g. Bengaluru" suggestions={["Bengaluru", "Pune", "Hyderabad", "Delhi NCR", "Mumbai"]} />
      </Field>

      <div className="grid gap-5 sm:grid-cols-[1fr_120px_1fr]">
        <Field label="Minimum salary (yearly)" htmlFor="salary">
          <Input
            id="salary"
            type="number"
            min={0}
            placeholder="e.g. 2500000"
            value={form.min_salary ?? ""}
            onChange={(e) => set("min_salary", e.target.value === "" ? null : Number(e.target.value))}
          />
        </Field>
        <Field label="Currency" htmlFor="currency">
          <Select id="currency" value={form.currency} onChange={(e) => set("currency", e.target.value)}>
            {["INR", "USD", "EUR", "GBP", "AED", "SGD", "CAD", "AUD"].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Notice period (days)" htmlFor="notice">
          <Input
            id="notice"
            type="number"
            min={0}
            max={365}
            placeholder="e.g. 30"
            value={form.notice_period_days ?? ""}
            onChange={(e) => set("notice_period_days", e.target.value === "" ? null : Number(e.target.value))}
          />
        </Field>
      </div>

      <div>
        <Label>Company size</Label>
        <div className="flex flex-wrap gap-2">
          {COMPANY_SIZES.map((size) => {
            const active = form.company_sizes.includes(size);
            return (
              <motion.button
                key={size}
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => toggleSize(size)}
                className={cn(
                  "cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                  active ? "border-brand-500 bg-brand-600 text-white" : "border-line bg-white text-muted hover:border-brand-300",
                )}
              >
                {SIZE_LABEL[size]}
              </motion.button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Industries you like">
          <TagInput value={form.industries} onChange={(v) => set("industries", v)} placeholder="e.g. Fintech" suggestions={["Fintech", "SaaS", "AI/ML", "E-commerce", "Healthtech", "Edtech"]} />
        </Field>
        <Field label="Companies to skip" hint="We'll never contact these">
          <TagInput value={form.excluded_companies} onChange={(v) => set("excluded_companies", v)} placeholder="e.g. current employer" />
        </Field>
      </div>

      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-white p-4">
        <input
          type="checkbox"
          checked={form.visa_required}
          onChange={(e) => set("visa_required", e.target.checked)}
          className="size-4 accent-brand-600"
        />
        <span className="text-sm">
          <span className="font-semibold">I need visa sponsorship</span>
          <span className="block text-muted">Only show jobs that can sponsor a work visa</span>
        </span>
      </label>

      <AnimatePresence>
        {error && (
          <motion.p initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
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
