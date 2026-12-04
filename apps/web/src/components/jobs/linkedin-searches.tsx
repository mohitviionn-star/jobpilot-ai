"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ChevronDown, ExternalLink, Link2, Pause, Play, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import type { LinkedInWorkMode } from "@jobpilot/jobs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { LocalTime } from "@/components/ui/local-time";
import { addLinkedInSearch, deleteLinkedInSearch, setLinkedInSearchEnabled, updateLinkedInSearch, type LinkedInSearchView } from "@/lib/actions/linkedin-searches";
import { cn } from "@/lib/utils";

const MAX = 3;
const MODES: { id: LinkedInWorkMode; label: string }[] = [
  { id: "remote", label: "Remote" },
  { id: "hybrid", label: "Hybrid" },
  { id: "onsite", label: "On-site" },
];

/**
 * "Paste your LinkedIn search once": we read the filters from the URL and run the same
 * search with every job search and every Autopilot run (at most once a day per URL).
 */
export function LinkedInSearches({ initial }: { initial: LinkedInSearchView[] }) {
  const [items, setItems] = useState(initial);
  const [open, setOpen] = useState(initial.length === 0);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; workModes: LinkedInWorkMode[]; location: string } | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy("add");
    const res = await addLinkedInSearch(url);
    setBusy(null);
    if (!res.ok || !res.data) return setError(res.ok ? "Couldn't save it." : res.error);
    setItems((xs) => [...xs, res.data!]);
    setUrl("");
  }

  async function toggle(s: LinkedInSearchView) {
    setBusy(s.id);
    const res = await setLinkedInSearchEnabled(s.id, !s.enabled);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setItems((xs) => xs.map((x) => (x.id === s.id ? { ...x, enabled: !s.enabled } : x)));
  }

  function startEdit(s: LinkedInSearchView) {
    setError(null);
    setEditing({ id: s.id, workModes: s.filters.workModes, location: s.filters.location ?? "" });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(editing.id);
    const res = await updateLinkedInSearch(editing.id, { workModes: editing.workModes, location: editing.location || null });
    setBusy(null);
    if (!res.ok || !res.data) return setError(res.ok ? "Couldn't save it." : res.error);
    setItems((xs) => xs.map((x) => (x.id === res.data!.id ? res.data! : x)));
    setEditing(null);
  }

  async function remove(s: LinkedInSearchView) {
    setBusy(s.id);
    const res = await deleteLinkedInSearch(s.id);
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setItems((xs) => xs.filter((x) => x.id !== s.id));
  }

  return (
    <div className="mt-6 rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-5 shadow-sm">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full cursor-pointer items-center justify-between gap-3 text-left">
        <span className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-lg shadow-sky-600/25">
            <Link2 className="size-5" />
          </span>
          <span>
            <span className="block font-bold">Your LinkedIn searches</span>
            <span className="block text-xs text-muted">
              {items.length
                ? `${items.filter((i) => i.enabled).length} active · run with every search and every Autopilot run`
                : "Paste a LinkedIn job search link once; we'll use the same filters every day"}
            </span>
          </span>
        </span>
        <ChevronDown className={cn("size-5 text-muted transition-transform", open && "rotate-180")} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="pt-4">
              {items.length > 0 && (
                <ul className="mb-4 space-y-2">
                  {items.map((s) => (
                    <li key={s.id} className={cn("flex flex-wrap items-center gap-3 rounded-2xl border bg-white px-4 py-3", s.enabled ? "border-line" : "border-dashed border-line opacity-60")}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{s.label}</p>
                        <p className="text-xs text-muted">
                          {s.last_run_at ? (
                            <>
                              Last run <LocalTime iso={s.last_run_at} /> · {s.last_found ?? 0} jobs found
                            </>
                          ) : (
                            "Runs with your next search"
                          )}
                          {!s.enabled && " · paused"}
                        </p>
                        {s.last_error && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-amber-700">
                            <AlertTriangle className="size-3.5" /> {s.last_error}
                          </p>
                        )}
                      </div>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" title="Open on LinkedIn" className="rounded-lg p-2 text-sky-700 hover:bg-sky-50">
                        <ExternalLink className="size-4" />
                      </a>
                      <Button size="sm" variant="ghost" onClick={() => (editing?.id === s.id ? setEditing(null) : startEdit(s))} title="Edit work mode and location">
                        <SlidersHorizontal className="size-4" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => toggle(s)} loading={busy === s.id} title={s.enabled ? "Pause" : "Resume"}>
                        {s.enabled ? <Pause className="size-4" /> : <Play className="size-4" />}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => remove(s)} disabled={busy === s.id} title="Delete">
                        <Trash2 className="size-4 text-rose-500" />
                      </Button>
                      {editing?.id === s.id && (
                        <form onSubmit={saveEdit} className="mt-1 w-full space-y-3 border-t border-line pt-3">
                          <p className="text-xs text-muted">
                            LinkedIn&apos;s AI search often leaves these out of the link. Set them here (nothing ticked = any work mode).
                          </p>
                          <div className="flex flex-wrap items-center gap-4 text-sm">
                            <span className="font-semibold">Work mode</span>
                            {MODES.map((m) => (
                              <label key={m.id} className="flex cursor-pointer items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  className="size-4 accent-sky-600"
                                  checked={editing.workModes.includes(m.id)}
                                  onChange={(e) =>
                                    setEditing({ ...editing, workModes: e.target.checked ? [...editing.workModes, m.id] : editing.workModes.filter((x) => x !== m.id) })
                                  }
                                />
                                {m.label}
                              </label>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold">Location</span>
                            <Input
                              value={editing.location}
                              onChange={(e) => setEditing({ ...editing, location: e.target.value })}
                              placeholder="e.g. India or Indore (empty = anywhere)"
                              className="min-w-56 flex-1"
                              maxLength={100}
                            />
                          </div>
                          <div className="flex gap-2">
                            <Button type="submit" size="sm" loading={busy === s.id}>
                              Save changes
                            </Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                              Cancel
                            </Button>
                          </div>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {items.length < MAX ? (
                <form onSubmit={add} className="flex flex-wrap gap-2">
                  <Input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://www.linkedin.com/jobs/search/?keywords=…&f_WT=2…"
                    className="min-w-64 flex-1"
                    required
                  />
                  <Button type="submit" loading={busy === "add"}>
                    <Plus className="size-4" /> Save search
                  </Button>
                </form>
              ) : (
                <p className="text-xs text-muted">You&apos;ve saved the maximum of {MAX} searches. Delete one to add another.</p>
              )}
              {error && <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

              <details className="mt-3 text-xs text-muted">
                <summary className="cursor-pointer font-semibold text-sky-700">How do I get the link?</summary>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>On LinkedIn, open Jobs and type a job title in the search box, then press Enter.</li>
                  <li>Set your filters (Date posted, Remote, Experience level, Job type…).</li>
                  <li>Copy the whole address from the browser&apos;s address bar and paste it here.</li>
                </ol>
                <p className="mt-2">
                  We only read the filters in the link and run the same search through our job sources (LinkedIn listings via Google for Jobs). Nothing is done with your LinkedIn account.
                </p>
              </details>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
