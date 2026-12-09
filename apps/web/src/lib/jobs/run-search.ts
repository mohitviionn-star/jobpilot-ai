import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  adzunaConfigured,
  dedupeHash,
  hardFilter,
  jsearchConfigured,
  pickForScoring,
  preScore,
  searchAdzuna,
  searchHimalayas,
  searchJobicy,
  searchJSearch,
  searchRemoteOk,
  searchRemotive,
  type ApiQuota,
  type LinkedInFilters,
  type NormalizedJob,
  type SearchQuery,
} from "@jobpilot/jobs";
import { scoreJobs } from "@/lib/ai/match-jobs";
import { withUserAi } from "@/lib/ai/anthropic";
import { buildSearchPlan, guessCountry, PLAN_SOURCES, publisherAllowed } from "@/lib/jobs/search-plan";
import { getQuotaSnapshot, MAX_SEARCHES_PER_HOUR, recordAdzunaCalls, recordJSearchQuota } from "@/lib/jobs/quota";
import type { PreferencesRow, ProfileRow, ResumeRow } from "@/lib/types";

const MAX_AI_SCORED = 24; // per search: keeps it fast and cheap
const RESCORE_AFTER_DAYS = 7;
const LINKEDIN_EVERY_MS = 20 * 60 * 60 * 1000; // each saved LinkedIn search runs at most ~once a day
const LINKEDIN_LOW_QUOTA = 40; // below this many JSearch requests left this month, saved searches fetch 1 page instead of 2
const LINKEDIN_AI_SLOTS = 10; // of the 24 AI places, up to 10 go to jobs from saved LinkedIn searches

export type SearchEvent =
  | { type: "step"; step: "plan" | "fetch" | "filter" | "score" | "save"; message: string }
  | { type: "source"; source: string; count: number; error?: string }
  | { type: "filter"; fetched: number; unique: number; kept: number; dropped: { reason: string; count: number }[] }
  | { type: "progress"; done: number; total: number }
  | { type: "done"; newMatches: number; scored: number; reused: number; topScore: number | null; unscored?: number }
  | { type: "error"; message: string };

export type SearchResult = Extract<SearchEvent, { type: "done" }>;

/** What the AI scorer needs to know about the candidate (same for searches and "Score with AI"). */
function candidateContext(profile: ProfileRow, prefs: PreferencesRow | null, resume: Pick<ResumeRow, "parsed_json"> | null, roles: string[], workModes: string[]) {
  return {
    targetRoles: roles,
    seniority: profile.seniority,
    yearsExperience: profile.years_experience,
    location: profile.location,
    workModes,
    locations: prefs?.locations ?? [],
    minSalary: prefs?.min_salary ?? null,
    currency: prefs?.currency ?? null,
    visaRequired: prefs?.visa_required ?? false,
    resume: resume?.parsed_json ?? null,
  };
}

const MAX_SCORED_PER_HOUR = 96; // "Score with AI" cost guard: about 4 clicks an hour

/**
 * "Score with AI": the AI reads the best not-yet-scored matches (by keyword fit), up to MAX_AI_SCORED per click.
 * No new fetching, so it doesn't use any job-API quota.
 */
export async function scoreUnscoredMatches(admin: SupabaseClient, userId: string): Promise<{ scored: number; remaining: number }> {
  return withUserAi(admin, userId, () => scoreUnscoredWork(admin, userId));
}

async function scoreUnscoredWork(admin: SupabaseClient, userId: string): Promise<{ scored: number; remaining: number }> {
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const { count: recent } = await admin.from("job_matches").select("job_id", { count: "exact", head: true }).eq("user_id", userId).eq("ai_scored", true).gte("matched_at", hourAgo);
  if ((recent ?? 0) >= MAX_SCORED_PER_HOUR) throw new SearchError("The AI already scored a lot of jobs for you this hour. Try again in a little while.");

  const [{ data: profile }, { data: prefs }, { data: resume }, { data: rows }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", userId).single<ProfileRow>(),
    admin.from("preferences").select("*").eq("user_id", userId).maybeSingle<PreferencesRow>(),
    admin.from("resumes").select("parsed_json").eq("user_id", userId).eq("is_master", true).maybeSingle<Pick<ResumeRow, "parsed_json">>(),
    admin
      .from("job_matches")
      .select(
        "job_id, job:jobs(source, external_id, title, company_name, company_domain, company_logo, location, country, work_mode, employment_type, salary_min, salary_max, salary_currency, description, apply_url, publisher, posted_at)",
      )
      .eq("user_id", userId)
      .eq("ai_scored", false)
      .in("status", ["new", "saved"])
      .order("keyword_score", { ascending: false })
      .limit(MAX_AI_SCORED),
  ]);
  if (!profile) throw new Error("Profile not found");
  type J = { source: NormalizedJob["source"]; external_id: string; title: string; company_name: string; company_domain: string | null; company_logo: string | null; location: string | null; country: string | null; work_mode: NormalizedJob["workMode"]; employment_type: string | null; salary_min: number | null; salary_max: number | null; salary_currency: string | null; description: string | null; apply_url: string; publisher: string | null; posted_at: string | null };
  const items = ((rows ?? []) as unknown as { job_id: string; job: J | null }[]).filter((r) => r.job);
  if (!items.length) return { scored: 0, remaining: 0 };

  const roles = profile.target_roles.length ? profile.target_roles : resume?.parsed_json?.headline ? [resume.parsed_json.headline] : [];
  const workModes = prefs?.work_modes?.length ? prefs.work_modes : ["remote", "hybrid", "onsite"];
  const idOf = new Map<NormalizedJob, string>();
  const jobs = items.map(({ job_id, job: j }) => {
    const n: NormalizedJob = {
      source: j!.source,
      externalId: j!.external_id,
      title: j!.title,
      companyName: j!.company_name,
      companyDomain: j!.company_domain,
      companyLogo: j!.company_logo,
      location: j!.location,
      country: j!.country,
      workMode: j!.work_mode,
      employmentType: j!.employment_type,
      salaryMin: j!.salary_min,
      salaryMax: j!.salary_max,
      salaryCurrency: j!.salary_currency,
      description: j!.description ?? "",
      applyUrl: j!.apply_url,
      publisher: j!.publisher,
      postedAt: j!.posted_at ? new Date(j!.posted_at) : null,
    };
    idOf.set(n, job_id);
    return n;
  });

  const scores = await scoreJobs(candidateContext(profile, prefs, resume, roles, workModes), jobs);
  await Promise.all(
    [...scores].map(([job, s]) =>
      admin
        .from("job_matches")
        .update({ score: s.score, verdict: s.verdict, reasons: s.reasons.slice(0, 3), gaps: s.gaps.slice(0, 3), ai_scored: true, matched_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("job_id", idOf.get(job)!),
    ),
  );
  const { count: remaining } = await admin.from("job_matches").select("job_id", { count: "exact", head: true }).eq("user_id", userId).eq("ai_scored", false).in("status", ["new", "saved"]);
  return { scored: scores.size, remaining: remaining ?? 0 };
}

/** A problem the user can act on (shown as-is). Other errors are logged and shown generically. */
export class SearchError extends Error {}

/**
 * The whole job search for ONE user: plan → fetch sources → dedupe → hard filters → keyword pre-rank → AI scoring → save.
 * Used by the Jobs page (streams progress live) and by Autopilot (runs in the background).
 * Uses the ADMIN client, so every query is filtered by userId.
 */
export async function runJobSearch(admin: SupabaseClient, userId: string, send: (e: SearchEvent) => void = () => {}): Promise<SearchResult> {
  return withUserAi(admin, userId, () => jobSearchWork(admin, userId, send));
}

async function jobSearchWork(admin: SupabaseClient, userId: string, send: (e: SearchEvent) => void): Promise<SearchResult> {
  let searchId: string | null = null;
  try {
    // ---- rate limit + shared API quotas ----
    const quota = await getQuotaSnapshot(admin, userId);
    if (quota.user.remaining <= 0) {
      const mins = quota.user.nextFreeAt ? Math.max(1, Math.ceil((new Date(quota.user.nextFreeAt).getTime() - Date.now()) / 60000)) : 60;
      throw new SearchError(`You've used all ${MAX_SEARCHES_PER_HOUR} searches for this hour. Next one frees up in ${mins} min. (Free job APIs have small quotas.)`);
    }

    // ---- load the candidate ----
    send({ type: "step", step: "plan", message: "Reading your profile and priorities" });
    const [{ data: profile }, { data: prefs }, { data: resume }, { data: sourceRows }] = await Promise.all([
      admin.from("profiles").select("*").eq("id", userId).single<ProfileRow>(),
      admin.from("preferences").select("*").eq("user_id", userId).maybeSingle<PreferencesRow>(),
      admin.from("resumes").select("parsed_json").eq("user_id", userId).eq("is_master", true).maybeSingle<Pick<ResumeRow, "parsed_json">>(),
      admin.from("job_source_settings").select("source, enabled").eq("user_id", userId),
    ]);
    if (!profile) throw new Error("Profile not found");

    const roles = profile.target_roles.length ? profile.target_roles : resume?.parsed_json?.headline ? [resume.parsed_json.headline] : [];
    if (!roles.length) throw new SearchError("Add at least one target role in Profile → Basics first.");
    const workModes = prefs?.work_modes?.length ? prefs.work_modes : ["remote", "hybrid", "onsite"];
    const enabled = (s: string) => sourceRows?.find((r) => r.source === s)?.enabled ?? true;
    const country = guessCountry(prefs?.currency ?? null, profile.location);
    // how many searches this user ran before: rotates roles and cities across searches
    const { count: searchIndex } = await admin.from("job_searches").select("id", { count: "exact", head: true }).eq("user_id", userId);
    const plan = buildSearchPlan({
      roles,
      workModes,
      locations: prefs?.locations ?? [],
      country,
      searchIndex: searchIndex ?? 0,
      enabled,
      adzunaReady: adzunaConfigured(),
      // skip JSearch when its free monthly quota is used up (saves a pointless failing call)
      jsearchReady: jsearchConfigured() && !quota.jsearch.exhausted,
    });
    if (quota.jsearch.configured && quota.jsearch.exhausted) {
      const reset = quota.jsearch.resetAt ? new Date(quota.jsearch.resetAt).toDateString() : "next month";
      send({ type: "source", source: "JSearch (LinkedIn · Indeed · Naukri…)", count: 0, error: `Free monthly quota used up. Resets ${reset}` });
    }

    // saved LinkedIn searches: each runs at most once a day (JSearch's free monthly quota is shared)
    const jsearchReady = jsearchConfigured() && !quota.jsearch.exhausted;
    const { data: liRows } = await admin.from("linkedin_searches").select("id, label, filters, last_run_at").eq("user_id", userId).eq("enabled", true);
    const liDue = jsearchReady
      ? (liRows ?? []).filter((s) => !s.last_run_at || Date.now() - new Date(s.last_run_at).getTime() > LINKEDIN_EVERY_MS)
      : [];

    const sourcesUsed = PLAN_SOURCES.filter((k) => plan[k].length);
    if (!sourcesUsed.length && !liDue.length) throw new SearchError("No job sources are available for your settings. Turn on a source in Connectors → Job sources.");

    const { data: searchRow } = await admin.from("job_searches").insert({ user_id: userId, queries: roles, sources: sourcesUsed }).select("id").single();
    searchId = searchRow?.id ?? null;

    // ---- fetch all sources in parallel ----
    const rotationNote = plan.allRoles.length > plan.roles.length ? ` (${plan.roles.length} of your ${plan.allRoles.length} roles; the others are searched next time)` : "";
    send({
      type: "step",
      step: "fetch",
      message: `Searching ${sourcesUsed.length} sources for ${plan.roles.join(", ")}${rotationNote}, prioritising ${workModes.join(" > ")}`,
    });
    const runSource = async (name: string, queries: SearchQuery[], fn: (q: SearchQuery) => Promise<NormalizedJob[]>) => {
      if (!queries.length) return [];
      const settled = await Promise.allSettled(queries.map(fn));
      const jobs = settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));
      const failed = settled.find((s) => s.status === "rejected") as PromiseRejectedResult | undefined;
      send({ type: "source", source: name, count: jobs.length, error: failed && !jobs.length ? String(failed.reason?.message ?? failed.reason) : undefined });
      return jobs;
    };
    let latestJSearchQuota: ApiQuota | null = null;
    const onJSearchQuota = (qt: ApiQuota) => {
      // keep the LOWEST remaining value seen (requests run in parallel)
      if (!latestJSearchQuota || (qt.remaining ?? Infinity) < (latestJSearchQuota.remaining ?? Infinity)) latestJSearchQuota = qt;
    };

    // ---- saved LinkedIn searches (same filters as the user's LinkedIn URL, run through JSearch) ----
    const liHashes = new Set<string>();
    // 2 pages (~20 jobs) per saved search, but only 1 when the shared JSearch monthly quota runs low
    const jsRemaining = quota.jsearch.remaining;
    const liPages = jsRemaining == null || jsRemaining >= LINKEDIN_LOW_QUOTA ? 2 : 1;
    const runLinkedIn = async (s: { id: string; label: string; filters: LinkedInFilters }) => {
      const f = s.filters;
      try {
        const remoteOnly = f.workModes.length === 1 && f.workModes[0] === "remote";
        const jobs = (
          await searchJSearch({ role: f.keywords, location: f.location ?? undefined, country: f.country ?? country, remoteOnly }, onJSearchQuota, {
            datePosted: f.datePosted,
            employmentTypes: f.jsearch.employmentTypes,
            jobRequirements: f.jsearch.jobRequirements,
            numPages: liPages,
          })
        ).filter((j) => !f.workModes.length || j.workMode === "unknown" || f.workModes.includes(j.workMode as "remote" | "hybrid" | "onsite"));
        jobs.forEach((j) => liHashes.add(dedupeHash(j.companyName, j.title, j.location)));
        send({ type: "source", source: `LinkedIn search: ${s.label}`, count: jobs.length });
        await admin.from("linkedin_searches").update({ last_run_at: new Date().toISOString(), last_found: jobs.length, last_error: null }).eq("id", s.id);
        return jobs;
      } catch (err) {
        const message = err instanceof Error ? err.message : "failed";
        send({ type: "source", source: `LinkedIn search: ${s.label}`, count: 0, error: message });
        await admin.from("linkedin_searches").update({ last_run_at: new Date().toISOString(), last_found: 0, last_error: message }).eq("id", s.id);
        return [];
      }
    };

    const fetched = (
      await Promise.all([
        runSource("Remotive", plan.remotive, searchRemotive),
        runSource("Himalayas", plan.himalayas, searchHimalayas),
        runSource("Jobicy", plan.jobicy, searchJobicy),
        runSource("RemoteOK", plan.remoteok, searchRemoteOk),
        runSource("Adzuna", plan.adzuna, searchAdzuna),
        runSource("JSearch (LinkedIn · Indeed · Naukri…)", plan.jsearch, (q) => searchJSearch(q, onJSearchQuota)),
        ...liDue.map((s) => runLinkedIn(s as { id: string; label: string; filters: LinkedInFilters })),
      ])
    )
      .flat()
      .filter((j) => j.source !== "jsearch" || publisherAllowed(j.publisher, enabled));

    // remember quota usage so everyone sees accurate limits before their next search
    await Promise.all([latestJSearchQuota ? recordJSearchQuota(admin, latestJSearchQuota) : null, recordAdzunaCalls(admin, plan.adzuna.length)]);

    // ---- dedupe + hard filters ----
    send({ type: "step", step: "filter", message: "Removing duplicates and applying your priorities" });
    const byHash = new Map<string, NormalizedJob>();
    for (const j of fetched) {
      const h = dedupeHash(j.companyName, j.title, j.location);
      // prefer the version with the longer description
      if (!byHash.has(h) || byHash.get(h)!.description.length < j.description.length) byHash.set(h, j);
    }
    const isLi = (j: NormalizedJob) => liHashes.has(dedupeHash(j.companyName, j.title, j.location));
    const baseFilters = {
      country,
      excludedCompanies: prefs?.excluded_companies ?? [],
      minSalary: prefs?.min_salary ?? null,
      salaryCurrency: prefs?.currency ?? null,
      maxAgeDays: 45,
    };
    const regular = hardFilter([...byHash.values()].filter((j) => !isLi(j)), {
      ...baseFilters,
      workModes: workModes as ("remote" | "hybrid" | "onsite")[],
      locations: prefs?.locations ?? [],
    });
    // the LinkedIn URL already says which work modes / places the user wants, so those filters
    // aren't applied twice; excluded companies, salary floor, age and remote-eligibility still are
    const fromLinkedIn = hardFilter([...byHash.values()].filter(isLi), { ...baseFilters, workModes: ["remote", "hybrid", "onsite"], locations: [] });
    const kept = [...regular.kept, ...fromLinkedIn.kept];
    const droppedMap = new Map<string, number>();
    for (const d of [...regular.dropped, ...fromLinkedIn.dropped]) droppedMap.set(d.reason, (droppedMap.get(d.reason) ?? 0) + d.count);
    const dropped = [...droppedMap].map(([reason, count]) => ({ reason, count }));
    send({ type: "filter", fetched: fetched.length, unique: byHash.size, kept: kept.length, dropped });

    if (!kept.length) {
      await admin.from("job_searches").update({ status: "done", fetched_count: fetched.length, finished_at: new Date().toISOString() }).eq("id", searchId);
      const done: SearchResult = { type: "done", newMatches: 0, scored: 0, reused: 0, topScore: null };
      send(done);
      return done;
    }

    // ---- save jobs to the shared catalogue ----
    const rows = kept.map((j) => ({
      source: j.source,
      external_id: j.externalId,
      dedupe_hash: dedupeHash(j.companyName, j.title, j.location),
      title: j.title,
      company_name: j.companyName,
      company_domain: j.companyDomain,
      company_logo: j.companyLogo,
      location: j.location,
      country: j.country,
      work_mode: j.workMode,
      employment_type: j.employmentType,
      salary_min: j.salaryMin,
      salary_max: j.salaryMax,
      salary_currency: j.salaryCurrency,
      description: j.description.slice(0, 20000),
      apply_url: j.applyUrl,
      publisher: j.publisher,
      posted_at: j.postedAt?.toISOString() ?? null,
      fetched_at: new Date().toISOString(),
    }));
    const { data: saved, error: saveErr } = await admin.from("jobs").upsert(rows, { onConflict: "dedupe_hash" }).select("id, dedupe_hash");
    if (saveErr) throw new Error(`Saving jobs failed: ${saveErr.message}`);
    const idByHash = new Map(saved!.map((r) => [r.dedupe_hash as string, r.id as string]));

    // ---- reuse recent scores; pick the most promising new ones for AI ----
    const { data: existing } = await admin.from("job_matches").select("job_id, matched_at, score, status, ai_scored").eq("user_id", userId).in("job_id", [...idByHash.values()]);
    const hasRow = new Set((existing ?? []).map((m) => m.job_id));
    // skipped by the AI: recently AI-scored jobs, and ones you already applied to or hid (no point paying to re-score those).
    // Jobs kept earlier WITHOUT an AI score stay candidates, so they get scored in a later search.
    const fresh = new Set(
      (existing ?? [])
        .filter(
          (m) =>
            m.status === "applied" ||
            m.status === "hidden" ||
            (m.ai_scored && Date.now() - new Date(m.matched_at).getTime() < RESCORE_AFTER_DAYS * 86_400_000),
        )
        .map((m) => m.job_id),
    );
    const skills = resume?.parsed_json?.skills ?? [];
    // ranked by keyword fit + the user's OWN work-mode priority, then AI places are shared
    // fairly across their ranked modes (the #1 mode is favoured, the others aren't locked out)
    const liKeywords = (liDue as { filters: LinkedInFilters }[]).map((s) => s.filters.keywords);
    const candidates = kept
      .filter((j) => !fresh.has(idByHash.get(dedupeHash(j.companyName, j.title, j.location))!))
      .map((j) => ({ job: j, score: preScore(j, [...plan.allRoles, ...liKeywords], skills, workModes) }));
    // jobs from the user's own LinkedIn searches get reserved AI places first (they asked for them explicitly)
    const liFirst = candidates.filter((c) => isLi(c.job)).sort((a, b) => b.score - a.score).slice(0, LINKEDIN_AI_SLOTS);
    const rest = candidates.filter((c) => !liFirst.includes(c));
    const toScore = [...liFirst.map((x) => x.job), ...pickForScoring(rest, workModes, MAX_AI_SCORED - liFirst.length).map((x) => x.job)];

    // ---- AI scoring ----
    send({ type: "step", step: "score", message: `AI is reading ${toScore.length} job descriptions against your resume` });
    send({ type: "progress", done: 0, total: toScore.length });
    const scores = toScore.length
      ? await scoreJobs(candidateContext(profile, prefs, resume, roles, workModes), toScore, {
          onProgress: (done, total) => send({ type: "progress", done, total }),
        })
      : new Map();

    // ---- save matches (status is left untouched for existing rows) ----
    send({ type: "step", step: "save", message: "Saving your matches" });
    const matchRows = [...scores].map(([job, s]) => ({
      user_id: userId,
      job_id: idByHash.get(dedupeHash(job.companyName, job.title, job.location))!,
      score: s.score,
      verdict: s.verdict,
      reasons: s.reasons.slice(0, 3),
      gaps: s.gaps.slice(0, 3),
      ai_scored: true,
      matched_at: new Date().toISOString(),
    }));
    if (matchRows.length) {
      const { error } = await admin.from("job_matches").upsert(matchRows, { onConflict: "user_id,job_id" });
      if (error) throw new Error(`Saving matches failed: ${error.message}`);
      // the AI's reading of the work mode is better than our keyword guess
      await Promise.all(
        [...scores]
          .filter(([job, s]) => s.work_mode !== "unknown" && s.work_mode !== job.workMode)
          .map(([job, s]) => admin.from("jobs").update({ work_mode: s.work_mode }).eq("id", idByHash.get(dedupeHash(job.companyName, job.title, job.location))!)),
      );
    }

    // ---- keep EVERY other job that passed your filters (no AI cost): shown as "not AI-scored yet" ----
    const scoredJobs = new Set(scores.keys());
    const unscoredRows = candidates
      .filter((c) => !scoredJobs.has(c.job))
      .map((c) => ({ id: idByHash.get(dedupeHash(c.job.companyName, c.job.title, c.job.location))!, keyword: c.score }))
      .filter((r) => r.id && !hasRow.has(r.id))
      .map((r) => ({ user_id: userId, job_id: r.id, score: 0, ai_scored: false, keyword_score: Math.max(0, Math.min(999, Math.round(r.keyword))), matched_at: new Date().toISOString() }));
    if (unscoredRows.length) {
      // ignoreDuplicates: never touch a row that already exists (keeps its score and status)
      const { error } = await admin.from("job_matches").upsert(unscoredRows, { onConflict: "user_id,job_id", ignoreDuplicates: true });
      if (error) console.error("[search] saving unscored jobs", error.message);
    }

    await admin
      .from("job_searches")
      .update({ status: "done", fetched_count: fetched.length, kept_count: kept.length, scored_count: matchRows.length, finished_at: new Date().toISOString() })
      .eq("id", searchId);

    const top = matchRows.length ? Math.max(...matchRows.map((m) => m.score)) : null;
    const done: SearchResult = { type: "done", newMatches: matchRows.length, scored: matchRows.length, reused: fresh.size, topScore: top, unscored: unscoredRows.length };
    send(done);
    return done;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Search failed";
    if (searchId) await admin.from("job_searches").update({ status: "failed", error: message, finished_at: new Date().toISOString() }).eq("id", searchId);
    throw err;
  }
}
