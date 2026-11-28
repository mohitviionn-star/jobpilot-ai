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
  type NormalizedJob,
  type SearchQuery,
} from "@jobpilot/jobs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { scoreJobs } from "@/lib/ai/match-jobs";
import { buildSearchPlan, guessCountry, PLAN_SOURCES, publisherAllowed } from "@/lib/jobs/search-plan";
import { getQuotaSnapshot, MAX_SEARCHES_PER_HOUR, recordAdzunaCalls, recordJSearchQuota } from "@/lib/jobs/quota";
import type { ApiQuota } from "@jobpilot/jobs";
import type { PreferencesRow, ProfileRow, ResumeRow } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_AI_SCORED = 24; // per search: keeps it fast and cheap
const RESCORE_AFTER_DAYS = 7;

export type SearchEvent =
  | { type: "step"; step: "plan" | "fetch" | "filter" | "score" | "save"; message: string }
  | { type: "source"; source: string; count: number; error?: string }
  | { type: "filter"; fetched: number; unique: number; kept: number; dropped: { reason: string; count: number }[] }
  | { type: "progress"; done: number; total: number }
  | { type: "done"; newMatches: number; scored: number; reused: number; topScore: number | null }
  | { type: "error"; message: string };

/**
 * POST /api/jobs/search
 * Runs: plan → fetch sources → dedupe → hard filters → keyword pre-rank → AI scoring → save.
 * Streams progress as NDJSON (one JSON object per line) so the page can animate it live.
 */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: SearchEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      const admin = createAdminClient();
      let searchId: string | null = null;

      try {
        // ---- rate limit + shared API quotas ----
        const quota = await getQuotaSnapshot(supabase, user.id);
        if (quota.user.remaining <= 0) {
          const mins = quota.user.nextFreeAt ? Math.max(1, Math.ceil((new Date(quota.user.nextFreeAt).getTime() - Date.now()) / 60000)) : 60;
          send({ type: "error", message: `You've used all ${MAX_SEARCHES_PER_HOUR} searches for this hour. Next one frees up in ${mins} min. (Free job APIs have small quotas.)` });
          return controller.close();
        }

        // ---- load the candidate ----
        send({ type: "step", step: "plan", message: "Reading your profile and priorities" });
        const [{ data: profile }, { data: prefs }, { data: resume }, { data: sourceRows }] = await Promise.all([
          supabase.from("profiles").select("*").eq("id", user.id).single<ProfileRow>(),
          supabase.from("preferences").select("*").eq("user_id", user.id).maybeSingle<PreferencesRow>(),
          supabase.from("resumes").select("parsed_json").eq("user_id", user.id).eq("is_master", true).maybeSingle<Pick<ResumeRow, "parsed_json">>(),
          supabase.from("job_source_settings").select("source, enabled").eq("user_id", user.id),
        ]);
        if (!profile) throw new Error("Profile not found");

        const roles = profile.target_roles.length ? profile.target_roles : resume?.parsed_json?.headline ? [resume.parsed_json.headline] : [];
        if (!roles.length) {
          send({ type: "error", message: "Add at least one target role in Profile → Basics first." });
          return controller.close();
        }
        const workModes = prefs?.work_modes?.length ? prefs.work_modes : ["remote", "hybrid", "onsite"];
        const enabled = (s: string) => sourceRows?.find((r) => r.source === s)?.enabled ?? true;
        const country = guessCountry(prefs?.currency ?? null, profile.location);
        // how many searches this user ran before: rotates roles and cities across searches
        const { count: searchIndex } = await supabase.from("job_searches").select("id", { count: "exact", head: true }).eq("user_id", user.id);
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

        const sourcesUsed = PLAN_SOURCES.filter((k) => plan[k].length);
        if (!sourcesUsed.length) {
          send({ type: "error", message: "No job sources are available for your settings. Turn on a source in Connectors → Job sources." });
          return controller.close();
        }

        const { data: searchRow } = await admin
          .from("job_searches")
          .insert({ user_id: user.id, queries: roles, sources: sourcesUsed })
          .select("id")
          .single();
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
        const fetched = (
          await Promise.all([
            runSource("Remotive", plan.remotive, searchRemotive),
            runSource("Himalayas", plan.himalayas, searchHimalayas),
            runSource("Jobicy", plan.jobicy, searchJobicy),
            runSource("RemoteOK", plan.remoteok, searchRemoteOk),
            runSource("Adzuna", plan.adzuna, searchAdzuna),
            runSource("JSearch (LinkedIn · Indeed · Naukri…)", plan.jsearch, (q) =>
              searchJSearch(q, (qt) => {
                // keep the LOWEST remaining value seen (requests run in parallel)
                if (!latestJSearchQuota || (qt.remaining ?? Infinity) < (latestJSearchQuota.remaining ?? Infinity)) latestJSearchQuota = qt;
              }),
            ),
          ])
        )
          .flat()
          .filter((j) => j.source !== "jsearch" || publisherAllowed(j.publisher, enabled));

        // remember quota usage so everyone sees accurate limits before their next search
        await Promise.all([
          latestJSearchQuota ? recordJSearchQuota(admin, latestJSearchQuota) : null,
          recordAdzunaCalls(admin, plan.adzuna.length),
        ]);

        // ---- dedupe + hard filters ----
        send({ type: "step", step: "filter", message: "Removing duplicates and applying your priorities" });
        const byHash = new Map<string, NormalizedJob>();
        for (const j of fetched) {
          const h = dedupeHash(j.companyName, j.title, j.location);
          // prefer the version with the longer description
          if (!byHash.has(h) || byHash.get(h)!.description.length < j.description.length) byHash.set(h, j);
        }
        const { kept, dropped } = hardFilter([...byHash.values()], {
          workModes: workModes as ("remote" | "hybrid" | "onsite")[],
          locations: prefs?.locations ?? [],
          country,
          excludedCompanies: prefs?.excluded_companies ?? [],
          minSalary: prefs?.min_salary ?? null,
          salaryCurrency: prefs?.currency ?? null,
          maxAgeDays: 45,
        });
        send({ type: "filter", fetched: fetched.length, unique: byHash.size, kept: kept.length, dropped });

        if (!kept.length) {
          await admin.from("job_searches").update({ status: "done", fetched_count: fetched.length, finished_at: new Date().toISOString() }).eq("id", searchId);
          send({ type: "done", newMatches: 0, scored: 0, reused: 0, topScore: null });
          return controller.close();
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
        const { data: existing } = await admin
          .from("job_matches")
          .select("job_id, matched_at, score")
          .eq("user_id", user.id)
          .in("job_id", [...idByHash.values()]);
        const fresh = new Set(
          (existing ?? []).filter((m) => Date.now() - new Date(m.matched_at).getTime() < RESCORE_AFTER_DAYS * 86_400_000).map((m) => m.job_id),
        );
        const skills = resume?.parsed_json?.skills ?? [];
        // ranked by keyword fit + the user's OWN work-mode priority, then AI places are shared
        // fairly across their ranked modes (the #1 mode is favoured, the others aren't locked out)
        const candidates = kept
          .filter((j) => !fresh.has(idByHash.get(dedupeHash(j.companyName, j.title, j.location))!))
          .map((j) => ({ job: j, score: preScore(j, plan.allRoles, skills, workModes) }));
        const toScore = pickForScoring(candidates, workModes, MAX_AI_SCORED).map((x) => x.job);

        // ---- AI scoring ----
        send({ type: "step", step: "score", message: `AI is reading ${toScore.length} job descriptions against your resume` });
        send({ type: "progress", done: 0, total: toScore.length });
        const scores = toScore.length
          ? await scoreJobs(
              {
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
              },
              toScore,
              { onProgress: (done, total) => send({ type: "progress", done, total }) },
            )
          : new Map();

        // ---- save matches (status is left untouched for existing rows) ----
        send({ type: "step", step: "save", message: "Saving your matches" });
        const matchRows = [...scores].map(([job, s]) => ({
          user_id: user.id,
          job_id: idByHash.get(dedupeHash(job.companyName, job.title, job.location))!,
          score: s.score,
          verdict: s.verdict,
          reasons: s.reasons.slice(0, 3),
          gaps: s.gaps.slice(0, 3),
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

        await admin
          .from("job_searches")
          .update({ status: "done", fetched_count: fetched.length, kept_count: kept.length, scored_count: matchRows.length, finished_at: new Date().toISOString() })
          .eq("id", searchId);

        const top = matchRows.length ? Math.max(...matchRows.map((m) => m.score)) : null;
        send({ type: "done", newMatches: matchRows.length, scored: matchRows.length, reused: fresh.size, topScore: top });
      } catch (err) {
        console.error("[jobs/search]", err);
        const message = err instanceof Error ? err.message : "Search failed";
        if (searchId) await admin.from("job_searches").update({ status: "failed", error: message, finished_at: new Date().toISOString() }).eq("id", searchId);
        send({ type: "error", message: "Search failed. Please try again in a minute." });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no", // tell Nginx not to buffer, so progress arrives live
    },
  });
}
