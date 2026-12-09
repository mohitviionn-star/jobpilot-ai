import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTOPILOT_DEFAULTS, type AutopilotJob, type AutopilotSettings } from "@jobpilot/shared";
import { runJobSearch, scoreUnscoredMatches, SearchError } from "@/lib/jobs/run-search";
import { runPipeline } from "@/lib/agents/pipeline";
import { norm, runOutreach } from "@/lib/agents/outreach";
import { domainOf } from "@/lib/agents/people-finder";

/**
 * One Autopilot run for one user (the "morning job"):
 *   1. search   find new jobs (optional, uses the same search as the Jobs page)
 *   2. pick     top N new matches ≥ min score, skipping companies inside the company cooldown
 *   3. jobs     for each: agent crew (research → tailor → PDF), then outreach (people → emails → Gmail drafts)
 * Jobs run ONE AT A TIME (gentle on the shared server, the AI budget and free API quotas).
 * One failing job never stops the others.
 */

export async function loadSettings(admin: SupabaseClient, userId: string): Promise<AutopilotSettings> {
  const { data } = await admin.from("autopilot_settings").select("*").eq("user_id", userId).maybeSingle();
  return { ...AUTOPILOT_DEFAULTS, ...(data ?? {}) };
}

/** Claim today's run (the unique (user_id, run_date) row is the lock). Returns null if it can't run now. */
export async function claimRun(admin: SupabaseClient, userId: string, runDate: string, trigger: "schedule" | "manual") {
  const fresh = { status: "running", phase: "search", jobs: [], summary: {}, error: null, trigger, started_at: new Date().toISOString(), finished_at: null };
  const { data: created } = await admin
    .from("autopilot_runs")
    .insert({ user_id: userId, run_date: runDate, ...fresh })
    .select("id")
    .maybeSingle();
  if (created) return created.id as string;
  if (trigger === "schedule") return null; // already ran (or running) today
  // manual "Run now": allowed again unless a run is in progress
  const { data: existing } = await admin.from("autopilot_runs").select("id, status").eq("user_id", userId).eq("run_date", runDate).single();
  if (!existing || existing.status === "running") return null;
  await admin.from("autopilot_runs").update(fresh).eq("id", existing.id);
  return existing.id as string;
}

type PickMatch = { job_id: string; score: number; job: { title: string; company_name: string; company_domain: string | null } | null };

/**
 * The selection rule, kept pure so it can be tested on fake data: best score first, at most
 * `dailyCount`, skip finished jobs, one job per company per day, skip companies in cooldown.
 */
export function chooseJobs(matches: PickMatch[], opts: { dailyCount: number; done: Set<string>; inCooldown: (name: string, domain: string | null) => boolean }) {
  const picked: AutopilotJob[] = [];
  const companiesToday = new Set<string>();
  let skippedCooldown = 0;
  for (const m of matches) {
    if (picked.length >= opts.dailyCount) break;
    const j = m.job;
    if (!j || opts.done.has(m.job_id)) continue;
    const company = norm(j.company_name);
    if (companiesToday.has(company)) continue; // one job per company per day
    if (opts.inCooldown(j.company_name, domainOf(j.company_domain))) {
      skippedCooldown++;
      continue;
    }
    companiesToday.add(company);
    picked.push({ job_id: m.job_id, title: j.title, company: j.company_name, score: m.score, status: "queued" });
  }
  return { picked, skippedCooldown };
}

/** Loads today's candidates (AI-scored, at or above the minimum score) and applies chooseJobs. */
async function pickToday(admin: SupabaseClient, userId: string, settings: AutopilotSettings) {
  const [{ data: matches }, { data: pipelines }, { data: recentContacts }, { data: gmail }, { data: outreachRuns }] = await Promise.all([
    admin
      .from("job_matches")
      .select("job_id, score, status, job:jobs(title, company_name, company_domain)")
      .eq("user_id", userId)
      // in_pipeline is included so jobs whose earlier run FAILED get another try (finished ones are skipped below)
      .in("status", ["new", "saved", "in_pipeline"])
      .eq("ai_scored", true) // never act on a job the AI hasn't read yet
      .gte("score", settings.min_score)
      .order("score", { ascending: false })
      .limit(200),
    admin.from("job_pipelines").select("job_id, status").eq("user_id", userId),
    settings.company_cooldown_days > 0
      ? admin
          .from("contact_log")
          .select("company_key")
          .eq("user_id", userId)
          .gte("drafted_at", new Date(Date.now() - settings.company_cooldown_days * 86_400_000).toISOString())
      : Promise.resolve({ data: [] as { company_key: string }[] }),
    admin.from("connections").select("status").eq("user_id", userId).eq("provider", "gmail").maybeSingle(),
    admin.from("outreach_runs").select("job_id, status").eq("user_id", userId),
  ]);
  // "finished" = crew done AND (outreach done, or outreach switched off). Anything else (failed, half-done) is retried.
  const outreachDone = new Set((outreachRuns ?? []).filter((o) => o.status === "done").map((o) => o.job_id));
  const done = new Set(
    (pipelines ?? [])
      .filter((p) => p.status === "running" || p.status === "queued" || (p.status === "done" && (!settings.run_outreach || outreachDone.has(p.job_id))))
      .map((p) => p.job_id),
  );
  const cooled = new Set((recentContacts ?? []).map((c) => c.company_key));
  // contact_log may hold "mercor.com" while a new job only knows the name "Mercor": compare both ways
  const inCooldown = (name: string, domain: string | null) => {
    const n = norm(name).replace(/\s+/g, "");
    return (!!domain && cooled.has(domain)) || [...cooled].some((k) => k.replace(/\s+/g, "") === n || k.split(".")[0] === n);
  };
  return { ...chooseJobs((matches ?? []) as unknown as PickMatch[], { dailyCount: settings.daily_count, done, inCooldown }), gmail };
}

export async function runAutopilot(admin: SupabaseClient, userId: string, runId: string) {
  const settings = await loadSettings(admin, userId);
  const notes: string[] = [];
  let jobs: AutopilotJob[] = [];
  const summary: Record<string, unknown> = { notes };
  const save = (patch: Record<string, unknown>) => admin.from("autopilot_runs").update({ jobs, summary, ...patch }).eq("id", runId);

  try {
    // ------------------------------------------------------------ 1. search
    if (settings.run_search) {
      await save({ phase: "search" });
      try {
        const r = await runJobSearch(admin, userId);
        summary.new_matches = r.newMatches;
        summary.top_score = r.topScore;
      } catch (err) {
        // no new search today (quota, no roles...): still work through matches we already have
        notes.push(`Search skipped: ${err instanceof SearchError ? err.message : "the job search failed"}. Used your existing matches.`);
        if (!(err instanceof SearchError)) console.error("[autopilot] search", userId, err);
      }
    }

    // ------------------------------------------------------------ 2. pick
    await save({ phase: "pick" });
    let pick = await pickToday(admin, userId, settings);

    // Searches keep more jobs than the AI scores at once ("not AI-scored yet"). Only when today's scored
    // matches aren't enough for your "Jobs per day", the AI reads one batch of those (best keyword
    // matches first) and we pick again. On a good day this step is skipped (saves AI cost).
    if (pick.picked.length < settings.daily_count) {
      try {
        const r = await scoreUnscoredMatches(admin, userId);
        if (r.scored) {
          summary.backlog_scored = r.scored;
          pick = await pickToday(admin, userId, settings);
        }
      } catch (err) {
        if (!(err instanceof SearchError)) console.error("[autopilot] backlog scoring", userId, err);
      }
    } else {
      summary.backlog_skipped = true;
    }

    const { picked, skippedCooldown, gmail } = pick;
    jobs = picked;
    summary.picked = picked.length;
    if (skippedCooldown) notes.push(`${skippedCooldown} good match(es) skipped: company contacted in the last ${settings.company_cooldown_days} days.`);
    if (picked.length && picked.length < settings.daily_count)
      notes.push(`Only ${picked.length} match${picked.length > 1 ? "es" : ""} scored ${settings.min_score}+ that you haven't worked on yet. Lower the minimum score to get more each day.`);
    if (!picked.length) notes.push(`No new matches scored ${settings.min_score}+ today. Lower the minimum score or add more target roles to widen the search.`);

    const outreachOn = settings.run_outreach && gmail?.status === "connected";
    if (settings.run_outreach && !outreachOn) notes.push("Gmail isn't connected, so only tailored resumes were made (no drafts).");

    // ------------------------------------------------------------ 3. jobs (one at a time)
    await save({ phase: "jobs" });
    const setJob = async (i: number, patch: Partial<AutopilotJob>) => {
      jobs = jobs.map((x, k) => (k === i ? { ...x, ...patch } : x));
      await save({});
    };
    for (let i = 0; i < jobs.length; i++) {
      const jobId = jobs[i].job_id;
      try {
        await setJob(i, { status: "crew" });
        await admin.from("job_pipelines").upsert(
          { user_id: userId, job_id: jobId, status: "queued", steps: {}, current_step: null, error: null },
          { onConflict: "user_id,job_id" },
        );
        await admin.from("job_matches").update({ status: "in_pipeline" }).eq("user_id", userId).eq("job_id", jobId);
        await runPipeline(admin, userId, jobId);
        const { data: p } = await admin.from("job_pipelines").select("status, error, steps").eq("user_id", userId).eq("job_id", jobId).single();
        if (p?.status !== "done") throw new Error(p?.error ?? "Agent crew failed");
        const research = (p.steps as Record<string, { status?: string; error?: string }> | null)?.research;
        const researchNote = research?.status === "skipped" && research.error ? "Research failed: used the job post only" : undefined;

        if (outreachOn) {
          await setJob(i, { status: "outreach" });
          await admin.from("outreach_runs").upsert(
            { user_id: userId, job_id: jobId, status: "queued", steps: {}, current_step: null, error: null, summary: {} },
            { onConflict: "user_id,job_id" },
          );
          await runOutreach(admin, userId, jobId);
          const { data: o } = await admin.from("outreach_runs").select("status, error, summary").eq("user_id", userId).eq("job_id", jobId).single();
          const s = (o?.summary ?? {}) as { drafts?: number; confirmed?: number };
          if (o?.status !== "done") throw new Error(o?.error ?? "Outreach failed");
          await setJob(i, { status: "done", drafts: s.drafts ?? 0, confirmed: s.confirmed ?? 0, note: [s.drafts ? undefined : "No confirmed email: on your Apply manually list", researchNote].filter(Boolean).join(" · ") || undefined });
        } else {
          await setJob(i, { status: "done", note: researchNote ?? "Tailored resume ready" });
        }
      } catch (err) {
        console.error("[autopilot] job", jobId, err);
        await setJob(i, { status: "failed", note: err instanceof Error ? err.message.slice(0, 200) : "Failed" });
      }
    }

    summary.drafts = jobs.reduce((n, j) => n + (j.drafts ?? 0), 0);
    summary.manual = jobs.filter((j) => j.status === "done" && outreachOn && !j.drafts).length;
    summary.failed = jobs.filter((j) => j.status === "failed").length;
    await save({ status: "done", phase: null, finished_at: new Date().toISOString() });
  } catch (err) {
    console.error("[autopilot]", userId, err);
    await save({ status: "failed", error: err instanceof Error ? err.message : "Autopilot failed", finished_at: new Date().toISOString() });
  }
}
