"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Bot, Check, CircleAlert, Loader2, MessageSquarePlus, Send, ShieldCheck, Sparkles, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ToolStatus = "running" | "done" | "error" | "waiting";
type Item =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string }
  | { kind: "tool"; id: string; name: string; title?: string; status: ToolStatus; summary?: string };
interface Approval {
  id: string;
  name: string;
  title: string;
  input: Record<string, unknown>;
}

const TOOL_LABEL: Record<string, string> = {
  get_my_profile: "Reading your profile",
  list_job_matches: "Looking through your matches",
  get_job_details: "Opening the job",
  get_agent_status: "Checking agent progress",
  get_last_search: "Checking your last search",
  run_job_search: "Searching for new jobs",
  run_agent_crew: "Running the agent crew",
  run_outreach: "Finding contacts and drafting emails",
  set_job_status: "Updating the job",
};

const SUGGESTIONS = [
  "What are my top 5 matches right now?",
  "Which of my matches are remote and scored 80+?",
  "Run the agents on my best match that hasn't been done yet",
  "How are the agents doing on my latest jobs?",
];

/** Tiny, safe markdown: **bold**, [links](https://…), and line breaks. No HTML injection possible. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {line.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g).map((part, j) => {
            const bold = part.match(/^\*\*([^*]+)\*\*$/);
            if (bold) return <b key={j}>{bold[1]}</b>;
            const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
            if (link)
              return (
                <a key={j} href={link[2]} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-600 underline-offset-2 hover:underline">
                  {link[1]}
                </a>
              );
            return <Fragment key={j}>{part}</Fragment>;
          })}
        </Fragment>
      ))}
    </>
  );
}

function ToolCard({ item }: { item: Extract<Item, { kind: "tool" }> }) {
  const label = TOOL_LABEL[item.name] ?? item.title ?? item.name;
  return (
    <div className="flex items-center gap-2 self-start rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-sm">
      <span className={cn("grid size-6 place-items-center rounded-lg", item.status === "error" ? "bg-rose-50 text-rose-600" : item.status === "done" ? "bg-emerald-50 text-emerald-600" : "bg-brand-50 text-brand-600")}>
        {item.status === "running" ? <Loader2 className="size-3.5 animate-spin" /> : item.status === "done" ? <Check className="size-3.5" /> : item.status === "error" ? <X className="size-3.5" /> : <Wrench className="size-3.5" />}
      </span>
      <span className="font-semibold">{label}</span>
      {item.summary && <span className="text-muted">· {item.summary}</span>}
    </div>
  );
}

export function CopilotView({
  threads,
  threadId: initialThread,
  initialItems,
  initialPending,
}: {
  threads: { id: string; title: string; updated_at: string }[];
  threadId: string | null;
  initialItems: Item[];
  initialPending: boolean;
}) {
  const router = useRouter();
  const [threadId, setThreadId] = useState(initialThread);
  const [items, setItems] = useState<Item[]>(initialItems);
  const [approval, setApproval] = useState<Approval | null>(null);
  const [hasPending, setHasPending] = useState(initialPending);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  // braces matter: newer browsers make scrollIntoView return a Promise, and an effect may only return a clean-up function
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [items, approval]);

  async function turn(body: { message?: string; decision?: "approve" | "reject" }) {
    setBusy(true);
    setApproval(null);
    setHasPending(false);
    if (body.message) setItems((xs) => [...xs, { kind: "user", text: body.message! }]);
    try {
      const res = await fetch("/api/copilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ threadId: threadId ?? undefined, ...body }) });
      if (!res.ok || !res.body) throw new Error(res.status === 401 ? "Please log in again." : `Copilot error (${res.status})`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines.filter(Boolean)) {
          const e = JSON.parse(line);
          if (e.type === "thread" && !threadId) {
            setThreadId(e.id);
            window.history.replaceState(null, "", `/copilot?t=${e.id}`);
          }
          if (e.type === "text") setItems((xs) => [...xs, { kind: "assistant", text: e.text }]);
          if (e.type === "tool")
            setItems((xs) => {
              const i = xs.findIndex((x) => x.kind === "tool" && x.id === e.id);
              const next: Item = { kind: "tool", id: e.id, name: e.name, title: e.title, status: e.status, summary: e.summary };
              return i >= 0 ? xs.map((x, k) => (k === i ? next : x)) : [...xs, next];
            });
          if (e.type === "approval") setApproval({ id: e.id, name: e.name, title: e.title, input: e.input });
          if (e.type === "error") setItems((xs) => [...xs, { kind: "assistant", text: `⚠ ${e.message}` }]);
        }
      }
    } catch (err) {
      setItems((xs) => [...xs, { kind: "assistant", text: `⚠ ${err instanceof Error ? err.message : "Something went wrong."}` }]);
    } finally {
      setBusy(false);
      router.refresh(); // update the chat list
    }
  }

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const m = text.trim();
    if (!m || busy) return;
    setText("");
    void turn({ message: m });
  }

  const showApproval = approval ?? (hasPending ? { id: "pending", name: "", title: "the action Copilot proposed", input: {} } : null);

  return (
    <div className="grid h-[calc(100dvh-7rem)] min-h-[520px] gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
      {/* chats */}
      <aside className="hidden flex-col gap-2 overflow-y-auto lg:flex">
        <Link href="/copilot" className="flex items-center gap-2 rounded-xl bg-brand-600 px-3 py-2.5 text-sm font-semibold text-white shadow-lg shadow-brand-600/25 hover:bg-brand-700">
          <MessageSquarePlus className="size-4" /> New chat
        </Link>
        {threads.map((t) => (
          <Link key={t.id} href={`/copilot?t=${t.id}`} className={cn("truncate rounded-xl px-3 py-2 text-sm hover:bg-white", t.id === threadId ? "bg-white font-semibold shadow-sm" : "text-muted")}>
            {t.title}
          </Link>
        ))}
      </aside>

      {/* chat */}
      <section className="flex min-h-0 flex-col rounded-3xl border border-line bg-white/70 shadow-sm backdrop-blur">
        <header className="flex items-center gap-3 border-b border-line px-5 py-3">
          <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 text-white">
            <Bot className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="font-bold">AI Copilot</p>
            <p className="truncate text-xs text-muted">Talks to JobPilot through its MCP tools. Actions wait for your approval.</p>
          </div>
          <Link href="/copilot" className="ml-auto rounded-lg p-2 text-muted hover:bg-canvas lg:hidden" aria-label="New chat">
            <MessageSquarePlus className="size-5" />
          </Link>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-5">
          {items.length === 0 && (
            <div className="m-auto max-w-lg text-center">
              <motion.span initial={{ scale: 0.8, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} className="mx-auto grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-xl shadow-brand-600/30">
                <Sparkles className="size-7" />
              </motion.span>
              <p className="mt-4 text-lg font-bold">Ask about your job search</p>
              <p className="mt-1 text-sm text-muted">I can read your matches and job details, and start the agents for you once you approve.</p>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => void turn({ message: s })} disabled={busy} className="cursor-pointer rounded-2xl border border-line bg-white px-4 py-3 text-left text-sm hover:border-brand-300 hover:bg-brand-50/40">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          <AnimatePresence initial={false}>
            {items.map((it, i) =>
              it.kind === "tool" ? (
                <motion.div key={`t-${it.id}`} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} className="flex">
                  <ToolCard item={it} />
                </motion.div>
              ) : (
                <motion.div
                  key={`m-${i}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={cn(
                    "max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed",
                    it.kind === "user" ? "self-end bg-brand-600 text-white" : "self-start border border-line bg-white text-ink",
                  )}
                >
                  {it.kind === "user" ? it.text : <Rich text={it.text} />}
                </motion.div>
              ),
            )}
          </AnimatePresence>

          {showApproval && !busy && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="self-start rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm">
              <p className="flex items-center gap-2 font-bold text-amber-900">
                <ShieldCheck className="size-4" /> Approve this action?
              </p>
              <p className="mt-1 text-amber-900">
                {TOOL_LABEL[showApproval.name] ?? showApproval.title}
                {typeof showApproval.input.job_id === "string" ? " for the selected job" : ""}. It may take a few minutes and use AI credits. Nothing is ever sent from your Gmail.
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => void turn({ decision: "approve" })}>
                  <Check className="size-4" /> Approve
                </Button>
                <Button size="sm" variant="outline" onClick={() => void turn({ decision: "reject" })}>
                  <X className="size-4" /> Reject
                </Button>
              </div>
            </motion.div>
          )}
          {busy && (
            <p className="flex items-center gap-2 self-start text-sm text-muted">
              <Loader2 className="size-4 animate-spin" /> Thinking…
            </p>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={submit} className="flex items-end gap-2 border-t border-line p-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) submit(e);
            }}
            rows={1}
            placeholder={showApproval ? "Or type a new message (this declines the pending action)" : "Ask Copilot… e.g. “Show my remote matches above 80”"}
            className="max-h-40 min-h-11 flex-1 resize-none rounded-xl border border-line bg-white px-4 py-2.5 text-[15px] focus:border-brand-400 focus:outline-none"
          />
          <Button type="submit" disabled={busy || !text.trim()} className="h-11">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </form>
        <p className="flex items-center gap-1 px-4 pb-3 text-[11px] text-muted">
          <CircleAlert className="size-3" /> Copilot can make mistakes. It only drafts emails; you always press Send yourself.
        </p>
      </section>
    </div>
  );
}
