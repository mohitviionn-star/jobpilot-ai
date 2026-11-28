"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, FileUp, PartyPopper, SlidersHorizontal, UserRound } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { BasicsForm } from "@/components/profile/basics-form";
import { PreferencesForm } from "@/components/profile/preferences-form";
import { ResumeUploader } from "@/components/profile/resume-uploader";
import { ResumeSummary } from "@/components/profile/resume-summary";
import { completeOnboarding } from "@/lib/actions/profile";
import type { PreferencesRow, ProfileRow, ResumeRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const STEPS = [
  { icon: UserRound, title: "About you", subtitle: "Tell us who you are and what you're aiming for." },
  { icon: SlidersHorizontal, title: "Your priorities", subtitle: "How and where you want to work. We'll only chase jobs that fit." },
  { icon: FileUp, title: "Your resume", subtitle: "Upload it once. Our AI reads it and every agent uses it from then on." },
];

function Confetti() {
  const pieces = Array.from({ length: 40 });
  const colors = ["#6366f1", "#a78bfa", "#34d399", "#fbbf24", "#f472b6"];
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {pieces.map((_, i) => (
        <motion.span
          key={i}
          className="absolute top-1/2 left-1/2 size-2.5 rounded-sm"
          style={{ backgroundColor: colors[i % colors.length] }}
          initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
          animate={{
            x: (Math.random() - 0.5) * 900,
            y: (Math.random() - 0.8) * 700,
            opacity: 0,
            rotate: Math.random() * 720,
            rotateX: Math.random() * 360,
          }}
          transition={{ duration: 1.6 + Math.random(), ease: "easeOut" }}
        />
      ))}
    </div>
  );
}

export function OnboardingWizard({
  profile,
  preferences,
  masterResume,
}: {
  profile: ProfileRow;
  preferences: PreferencesRow | null;
  masterResume: ResumeRow | null;
}) {
  const router = useRouter();
  const [step, setStep] = useState(Math.min(profile.onboarding_step, 2));
  const [direction, setDirection] = useState(1);
  const [resume, setResume] = useState<ResumeRow | null>(masterResume);
  const [finishing, setFinishing] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = (to: number) => {
    setDirection(to > step ? 1 : -1);
    setStep(to);
  };

  async function finish() {
    setFinishing(true);
    setError(null);
    const res = await completeOnboarding();
    if (!res.ok) {
      setFinishing(false);
      return setError(res.error);
    }
    setCelebrate(true);
    setTimeout(() => {
      router.push("/dashboard");
      router.refresh();
    }, 1400);
  }

  const current = STEPS[step];

  return (
    <div className="bg-grid-light relative min-h-dvh overflow-hidden">
      <motion.div
        className="absolute -top-40 -right-40 size-[36rem] rounded-full bg-brand-200/50 blur-3xl"
        animate={{ scale: [1, 1.1, 1] }}
        transition={{ duration: 12, repeat: Infinity }}
      />
      <motion.div
        className="absolute -bottom-40 -left-40 size-[30rem] rounded-full bg-violet-200/40 blur-3xl"
        animate={{ scale: [1.1, 1, 1.1] }}
        transition={{ duration: 14, repeat: Infinity }}
      />
      {celebrate && <Confetti />}

      <div className="relative mx-auto max-w-3xl px-5 py-8">
        <header className="flex items-center justify-between">
          <Logo />
          <span className="text-sm font-medium text-muted">
            Step {step + 1} of {STEPS.length}
          </span>
        </header>

        {/* stepper */}
        <div className="mt-10 flex items-center">
          {STEPS.map((s, i) => {
            const done = i < step || (i === 2 && !!resume);
            const active = i === step;
            return (
              <div key={s.title} className="flex flex-1 items-center last:flex-none">
                <motion.div
                  animate={{ scale: active ? 1.1 : 1 }}
                  className={cn(
                    "grid size-11 place-items-center rounded-2xl border-2 transition-colors",
                    done ? "border-emerald-500 bg-emerald-500 text-white" : active ? "border-brand-600 bg-brand-600 text-white shadow-lg shadow-brand-600/30" : "border-line bg-white text-slate-400",
                  )}
                >
                  {done && !active ? <Check className="size-5" strokeWidth={3} /> : <s.icon className="size-5" />}
                </motion.div>
                {i < STEPS.length - 1 && (
                  <div className="mx-2 h-1 flex-1 overflow-hidden rounded-full bg-line">
                    <motion.div
                      className="h-full rounded-full bg-gradient-to-r from-brand-500 to-emerald-500"
                      initial={false}
                      animate={{ width: i < step ? "100%" : "0%" }}
                      transition={{ duration: 0.5 }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 3D flipping step card */}
        <div className="mt-8" style={{ perspective: 1400 }}>
          <AnimatePresence mode="wait" custom={direction}>
            <motion.section
              key={step}
              custom={direction}
              initial={{ opacity: 0, rotateY: direction * 25, x: direction * 80, scale: 0.96 }}
              animate={{ opacity: 1, rotateY: 0, x: 0, scale: 1 }}
              exit={{ opacity: 0, rotateY: direction * -25, x: direction * -80, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 160, damping: 22 }}
              style={{ transformStyle: "preserve-3d" }}
              className="rounded-3xl border border-white bg-white/80 p-6 shadow-2xl shadow-brand-900/10 backdrop-blur-xl sm:p-10"
            >
              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{current.title}</h1>
              <p className="mt-1.5 text-muted">{current.subtitle}</p>
              <div className="mt-8">
                {step === 0 && <BasicsForm profile={profile} submitLabel="Continue" onSaved={() => go(1)} />}
                {step === 1 && <PreferencesForm preferences={preferences} submitLabel="Continue" onSaved={() => go(2)} />}
                {step === 2 && (
                  <div className="space-y-6">
                    {resume?.parsed_json ? (
                      <>
                        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
                          <PartyPopper className="size-4" /> Resume read successfully. Here&apos;s what we found:
                        </div>
                        <ResumeSummary resume={resume.parsed_json} />
                        <p className="text-xs text-muted">You can fix anything later in Profile → Resume.</p>
                        <button
                          type="button"
                          onClick={() => setResume(null)}
                          className="cursor-pointer text-sm font-semibold text-brand-600 hover:underline"
                        >
                          Upload a different file
                        </button>
                      </>
                    ) : (
                      <ResumeUploader userId={profile.id} onParsed={setResume} />
                    )}
                    {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
                    <div className="flex justify-end">
                      <Button size="lg" disabled={!resume?.parsed_json} loading={finishing} onClick={finish}>
                        Launch my autopilot 🚀
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </motion.section>
          </AnimatePresence>
        </div>

        {step > 0 && (
          <Button variant="ghost" className="mt-4" onClick={() => go(step - 1)}>
            <ArrowLeft className="size-4" /> Back
          </Button>
        )}
      </div>
    </div>
  );
}
