import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { RunsView, type RunRow } from "@/components/runs/runs-view";

export const metadata: Metadata = { title: "Agent runs" };

/** Every job the agent crew / outreach has worked on, newest first. Everything is saved, so this survives logout. */
export default async function RunsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: pipelines }, { data: outreach }] = await Promise.all([
    supabase
      .from("job_pipelines")
      .select("job_id, status, steps, error, updated_at, job:jobs(title, company_name, company_logo, apply_url)")
      .eq("user_id", user!.id)
      .order("updated_at", { ascending: false })
      .limit(200),
    supabase.from("outreach_runs").select("job_id, status, steps, summary, error, updated_at").eq("user_id", user!.id),
  ]);
  const ids = (pipelines ?? []).map((p) => p.job_id);
  const { data: matches } = ids.length
    ? await supabase.from("job_matches").select("job_id, score, status").eq("user_id", user!.id).in("job_id", ids)
    : { data: [] };

  const rows: RunRow[] = (pipelines ?? [])
    .filter((p) => p.job)
    .map((p) => {
      const job = p.job as unknown as { title: string; company_name: string; company_logo: string | null; apply_url: string };
      const o = outreach?.find((x) => x.job_id === p.job_id);
      const m = matches?.find((x) => x.job_id === p.job_id);
      const s = (o?.summary ?? {}) as { contacts?: number; confirmed?: number; drafts?: number };
      const last = [p.updated_at, o?.updated_at].filter(Boolean).sort().at(-1)!;
      return {
        jobId: p.job_id,
        ...job,
        score: m?.score ?? null,
        applied: m?.status === "applied",
        crew: { status: p.status, steps: p.steps as Record<string, { status: string }>, error: p.error },
        outreach: o ? { status: o.status, steps: o.steps as Record<string, { status: string }>, error: o.error, contacts: s.contacts ?? 0, confirmed: s.confirmed ?? 0, drafts: s.drafts ?? 0 } : null,
        updatedAt: last,
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return <RunsView rows={rows} />;
}
