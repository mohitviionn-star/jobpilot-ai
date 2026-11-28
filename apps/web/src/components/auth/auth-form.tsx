"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail, User, Wand2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { cn, siteUrl } from "@/lib/utils";

type Mode = "login" | "signup";
type Method = "password" | "magic";

const GOOGLE_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";

function passwordStrength(pw: string) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const levels = [
    { label: "Too short", color: "bg-rose-500" },
    { label: "Weak", color: "bg-rose-500" },
    { label: "Fair", color: "bg-amber-500" },
    { label: "Good", color: "bg-lime-500" },
    { label: "Strong", color: "bg-emerald-500" },
    { label: "Excellent", color: "bg-emerald-600" },
  ];
  return { score, ...levels[score] };
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h6a5.1 5.1 0 0 1-2.2 3.4v2.8h3.6c2-1.9 3.2-4.7 3.2-8.2z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 9.9l3.7-2.8z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4z" />
    </svg>
  );
}

const fade = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -12 },
};

export function AuthForm({ mode, next, initialError }: { mode: Mode; next?: string; initialError?: string }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [method, setMethod] = useState<Method>("password");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [shakeKey, setShakeKey] = useState(0);

  const strength = passwordStrength(password);
  const isSignup = mode === "signup";
  const useMagic = !isSignup && method === "magic";
  const redirectAfter = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  const callbackUrl = siteUrl(`/auth/callback?next=${encodeURIComponent(isSignup ? "/onboarding" : redirectAfter)}`);

  const fail = (msg: string) => {
    setError(msg);
    setShakeKey((k) => k + 1);
    setLoading(false);
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (isSignup) {
      if (strength.score < 2) return fail("Please choose a stronger password (8+ characters, mix letters and numbers).");
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName }, emailRedirectTo: callbackUrl },
      });
      if (error) return fail(error.message);
      // If email confirmation is OFF in Supabase, we already have a session
      if (data.session) {
        router.push("/onboarding");
        router.refresh();
      } else {
        router.push(`/check-email?email=${encodeURIComponent(email)}`);
      }
      return;
    }

    if (useMagic) {
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callbackUrl } });
      if (error) return fail(error.message);
      router.push(`/check-email?email=${encodeURIComponent(email)}&type=magic`);
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return fail(error.message === "Invalid login credentials" ? "Email or password is incorrect." : error.message);
    router.push(redirectAfter);
    router.refresh();
  }

  async function onGoogle() {
    setLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callbackUrl } });
    if (error) fail(error.message);
  }

  return (
    <div className="w-full max-w-md">
      <motion.div {...fade} transition={{ duration: 0.4 }}>
        <h2 className="text-3xl font-extrabold tracking-tight text-ink">
          {isSignup ? "Start your autopilot" : "Welcome back, pilot"}
        </h2>
        <p className="mt-2 text-muted">
          {isSignup
            ? "Create your free account. Setup takes about 3 minutes."
            : "Log in to see today's matches and drafts."}
        </p>
      </motion.div>

      {GOOGLE_ENABLED && (
        <motion.div {...fade} transition={{ duration: 0.4, delay: 0.05 }} className="mt-8">
          <Button type="button" variant="outline" size="lg" className="w-full" onClick={onGoogle} disabled={loading}>
            <GoogleIcon /> Continue with Google
          </Button>
          <div className="my-6 flex items-center gap-3 text-xs font-medium tracking-wider text-slate-400 uppercase">
            <span className="h-px flex-1 bg-line" /> or with email <span className="h-px flex-1 bg-line" />
          </div>
        </motion.div>
      )}

      {!isSignup && (
        <motion.div
          {...fade}
          transition={{ duration: 0.4, delay: 0.1 }}
          className={cn("relative grid grid-cols-2 rounded-xl bg-slate-100 p-1", !GOOGLE_ENABLED && "mt-8")}
        >
          {(["password", "magic"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMethod(m);
                setError(null);
              }}
              className={cn(
                "relative z-10 flex cursor-pointer items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition-colors",
                method === m ? "text-brand-700" : "text-muted hover:text-ink",
              )}
            >
              {method === m && (
                <motion.span
                  layoutId="auth-method-pill"
                  className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              {m === "password" ? <KeyRound className="size-4" /> : <Wand2 className="size-4" />}
              {m === "password" ? "Password" : "Magic link"}
            </button>
          ))}
        </motion.div>
      )}

      <motion.form
        key={shakeKey}
        onSubmit={onSubmit}
        animate={shakeKey ? { x: [0, -10, 10, -6, 6, 0] } : undefined}
        transition={{ duration: 0.4 }}
        className={cn("space-y-4", isSignup && !GOOGLE_ENABLED ? "mt-8" : "mt-6")}
      >
        <AnimatePresence initial={false}>
          {isSignup && (
            <motion.div key="name" {...fade} transition={{ duration: 0.3 }}>
              <Label htmlFor="name">Full name</Label>
              <div className="relative">
                <User className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="name"
                  required
                  autoComplete="name"
                  placeholder="Aarav Sharma"
                  className="pl-10"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div>
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              className="pl-10"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        <AnimatePresence initial={false} mode="popLayout">
          {!useMagic ? (
            <motion.div key="password" {...fade} transition={{ duration: 0.25 }}>
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Lock className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="password"
                  type={showPw ? "text" : "password"}
                  required
                  minLength={isSignup ? 8 : undefined}
                  autoComplete={isSignup ? "new-password" : "current-password"}
                  placeholder={isSignup ? "At least 8 characters" : "Your password"}
                  className="pr-10 pl-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-ink"
                  aria-label={showPw ? "Hide password" : "Show password"}
                >
                  {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {isSignup && password && (
                <div className="mt-2">
                  <div className="grid grid-cols-5 gap-1">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <motion.span
                        key={i}
                        className={cn("h-1.5 rounded-full", i < strength.score ? strength.color : "bg-slate-200")}
                        initial={false}
                        animate={{ scaleX: i < strength.score ? 1 : 0.9, opacity: i < strength.score ? 1 : 0.6 }}
                      />
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-muted">{strength.label}</p>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.p
              key="magic-hint"
              {...fade}
              transition={{ duration: 0.25 }}
              className="rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-800"
            >
              ✨ We&apos;ll email you a one-click sign-in link. No password needed.
            </motion.p>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {error && (
            <motion.p
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"
              role="alert"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        <Button type="submit" size="lg" className="group w-full" loading={loading}>
          {isSignup ? "Create account" : useMagic ? "Email me a link" : "Log in"}
          {!loading && <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />}
        </Button>
      </motion.form>

      <p className="mt-8 text-center text-sm text-muted">
        {isSignup ? "Already have an account? " : "New to JobPilot? "}
        <Link
          href={isSignup ? "/login" : "/signup"}
          className="font-semibold text-brand-600 underline-offset-4 hover:underline"
        >
          {isSignup ? "Log in" : "Create a free account"}
        </Link>
      </p>
      {isSignup && (
        <p className="mt-4 text-center text-xs text-slate-400">
          By continuing you agree to our Terms and Privacy Policy.
        </p>
      )}
    </div>
  );
}
