"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { LocalTime } from "@/components/ui/local-time";
import { createMcpToken, revokeMcpToken, type McpTokenView } from "@/lib/actions/mcp-tokens";

/** Create / revoke personal tokens and show the one-line command for Claude Code. */
export function McpTokens({ initial, mcpUrl }: { initial: McpTokenView[]; mcpUrl: string }) {
  const [items, setItems] = useState(initial);
  const [name, setName] = useState("Claude Code");
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const command = fresh ? `claude mcp add --transport http jobpilot ${mcpUrl} --header "Authorization: Bearer ${fresh}"` : "";

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy("create");
    const res = await createMcpToken(name);
    setBusy(null);
    if (!res.ok || !res.data) return setError(res.ok ? "Couldn't create it." : res.error);
    setFresh(res.data.token);
    setCopied(false);
    setItems((xs) => [res.data!.item, ...xs]);
  }

  async function revoke(id: string) {
    setBusy(id);
    const res = await revokeMcpToken(id);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setItems((xs) => xs.filter((x) => x.id !== id));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
    } catch {
      setError("Copy failed: select the text and copy it manually.");
    }
  }

  return (
    <div className="mt-5 space-y-4">
      {fresh && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-semibold text-emerald-900">Token created. Copy it now: it won&apos;t be shown again.</p>
          <p className="mt-1 text-xs text-emerald-800">Run this once in a terminal to add JobPilot to Claude Code:</p>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-white p-3 text-xs break-all whitespace-pre-wrap text-ink">{command}</pre>
          <div className="mt-2 flex gap-2">
            <Button size="sm" onClick={copy}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy command"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>
              Done
            </Button>
          </div>
        </div>
      )}

      <form onSubmit={create} className="flex flex-wrap gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Claude Code on my laptop" className="min-w-56 flex-1" />
        <Button type="submit" size="sm" loading={busy === "create"}>
          <Plus className="size-4" /> Create token
        </Button>
      </form>
      {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((t) => (
            <li key={t.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2">
              <KeyRound className="size-4 shrink-0 text-brand-600" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {t.name} <span className="font-mono text-xs text-muted">••••{t.token_hint}</span>
                </p>
                <p className="text-xs text-muted">{t.last_used_at ? <>Last used <LocalTime iso={t.last_used_at} /></> : "Not used yet"}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => revoke(t.id)} loading={busy === t.id} title="Revoke">
                <Trash2 className="size-4 text-rose-500" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
