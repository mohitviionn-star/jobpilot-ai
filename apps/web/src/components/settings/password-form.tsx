"use client";

import { useMemo, useState } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";

/**
 * Set or change the account password while logged in.
 * Handy because magic links depend on Supabase's small free email allowance (~2 emails/hour).
 */
export function PasswordForm() {
  const supabase = useMemo(() => createClient(), []);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (pw.length < 8) return setMsg({ ok: false, text: "Use at least 8 characters." });
    if (pw !== confirm) return setMsg({ ok: false, text: "The two passwords don't match." });
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setPw("");
    setConfirm("");
    setMsg({ ok: true, text: "Password saved. You can now log in with the Password tab, here and on the live site." });
  }

  return (
    <form onSubmit={onSubmit} className="mt-5 space-y-3">
      <div className="relative">
        <KeyRound className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
        <Input type={show ? "text" : "password"} autoComplete="new-password" placeholder="New password (8+ characters)" className="pr-10 pl-10" value={pw} onChange={(e) => setPw(e.target.value)} />
        <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-ink" aria-label={show ? "Hide password" : "Show password"}>
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      <Input type={show ? "text" : "password"} autoComplete="new-password" placeholder="Repeat the new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {msg && <p className={msg.ok ? "rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800" : "rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700"}>{msg.text}</p>}
      <Button type="submit" size="sm" loading={busy}>
        Save password
      </Button>
    </form>
  );
}
