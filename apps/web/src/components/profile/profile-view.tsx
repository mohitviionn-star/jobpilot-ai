"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { FileText, SlidersHorizontal, UserRound } from "lucide-react";
import { Card } from "@/components/ui/card";
import { BasicsForm } from "./basics-form";
import { PreferencesForm } from "./preferences-form";
import { ResumeEditor } from "./resume-editor";
import { ResumeUploader } from "./resume-uploader";
import type { PreferencesRow, ProfileRow, ResumeRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "basics", label: "Basics", icon: UserRound },
  { id: "preferences", label: "Priorities", icon: SlidersHorizontal },
  { id: "resume", label: "Resume", icon: FileText },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function ProfileView({
  profile,
  preferences,
  resume,
  initialTab,
}: {
  profile: ProfileRow;
  preferences: PreferencesRow | null;
  resume: ResumeRow | null;
  initialTab?: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>(TABS.some((t) => t.id === initialTab) ? (initialTab as TabId) : "basics");
  const [replacing, setReplacing] = useState(false);

  return (
    <div>
      <h1 className="text-3xl font-extrabold tracking-tight">Your profile</h1>
      <p className="mt-1 text-muted">Every JobPilot agent reads from this. Keep it accurate and they&apos;ll do better work.</p>

      <div className="mt-8 inline-flex rounded-2xl border border-line bg-white p-1 shadow-sm">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "relative flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors",
              tab === t.id ? "text-white" : "text-muted hover:text-ink",
            )}
          >
            {tab === t.id && (
              <motion.span layoutId="profile-tab" className="absolute inset-0 -z-0 rounded-xl bg-brand-600 shadow-md shadow-brand-600/30" transition={{ type: "spring", stiffness: 400, damping: 32 }} />
            )}
            <t.icon className="relative size-4" />
            <span className="relative">{t.label}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.25 }}
          className="mt-6"
        >
          {tab === "basics" && (
            <Card className="p-6 sm:p-8">
              <BasicsForm profile={profile} onSaved={() => router.refresh()} />
            </Card>
          )}
          {tab === "preferences" && (
            <Card className="p-6 sm:p-8">
              <PreferencesForm preferences={preferences} onSaved={() => router.refresh()} />
            </Card>
          )}
          {tab === "resume" && (
            <div className="space-y-6">
              <Card className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-2xl bg-brand-50 text-brand-600">
                    <FileText className="size-5" />
                  </span>
                  <div>
                    <p className="font-semibold">{resume?.file_name ?? "No resume uploaded"}</p>
                    <p className="text-xs text-muted">
                      Master resume · updated {resume ? new Date(resume.updated_at).toLocaleDateString() : "never"}
                    </p>
                  </div>
                </div>
                <button onClick={() => setReplacing((r) => !r)} className="cursor-pointer text-sm font-semibold text-brand-600 hover:underline">
                  {replacing ? "Cancel" : "Upload a new version"}
                </button>
              </Card>

              <AnimatePresence>
                {replacing && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                    <ResumeUploader
                      userId={profile.id}
                      onParsed={() => {
                        setReplacing(false);
                        router.refresh();
                      }}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {resume?.parsed_json && <ResumeEditor key={resume.updated_at} resumeId={resume.id} initial={resume.parsed_json} />}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
