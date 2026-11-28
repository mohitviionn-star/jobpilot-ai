/**
 * Re-computes every job's dedupe_hash with the CURRENT rules and merges duplicates.
 * Run after changing dedupeHash() in packages/jobs/src/normalize.ts.
 *
 *   pnpm --filter web jobs:rehash            -> dry run (shows what would change)
 *   pnpm --filter web jobs:rehash --apply    -> actually merge
 *
 * Merge rules: keep the copy with the longest description; move each user's match to it
 * (keeping a Saved/Applied/Hidden status rather than "new"), then delete the extra copy.
 */
import { createClient } from "@supabase/supabase-js";
import { dedupeHash } from "@jobpilot/jobs";

const APPLY = process.argv.includes("--apply");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

type JobRow = { id: string; title: string; company_name: string; location: string | null; description: string; dedupe_hash: string };
type MatchRow = { user_id: string; job_id: string; score: number; status: string };

const jobs: JobRow[] = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await admin.from("jobs").select("id, title, company_name, location, description, dedupe_hash").range(from, from + 999);
  if (error) throw error;
  jobs.push(...(data as JobRow[]));
  if (!data || data.length < 1000) break;
}

const groups = new Map<string, JobRow[]>();
for (const j of jobs) {
  const h = dedupeHash(j.company_name, j.title, j.location);
  groups.set(h, [...(groups.get(h) ?? []), j]);
}

let merged = 0;
let rehashed = 0;
for (const [hash, rows] of groups) {
  rows.sort((a, b) => b.description.length - a.description.length);
  const [keep, ...dups] = rows;

  for (const dup of dups) {
    merged++;
    console.log(`MERGE  "${dup.title}"  ->  "${keep.title}"  @ ${keep.company_name}`);
    if (!APPLY) continue;
    const { data: dupMatches } = await admin.from("job_matches").select("user_id, job_id, score, status").eq("job_id", dup.id);
    for (const m of (dupMatches ?? []) as MatchRow[]) {
      const { data: existing } = await admin.from("job_matches").select("status, score").eq("user_id", m.user_id).eq("job_id", keep.id).maybeSingle();
      if (existing) {
        // user already has the keeper: carry over a meaningful status, then drop the duplicate match
        if (existing.status === "new" && m.status !== "new") await admin.from("job_matches").update({ status: m.status }).eq("user_id", m.user_id).eq("job_id", keep.id);
        await admin.from("job_matches").delete().eq("user_id", m.user_id).eq("job_id", dup.id);
      } else {
        await admin.from("job_matches").update({ job_id: keep.id }).eq("user_id", m.user_id).eq("job_id", dup.id);
      }
    }
    await admin.from("jobs").delete().eq("id", dup.id);
  }

  if (keep.dedupe_hash !== hash) {
    rehashed++;
    if (APPLY) {
      const { error } = await admin.from("jobs").update({ dedupe_hash: hash }).eq("id", keep.id);
      if (error) console.error("rehash failed", keep.id, error.message);
    }
  }
}

console.log(`\n${jobs.length} jobs · ${merged} duplicates ${APPLY ? "merged" : "would be merged"} · ${rehashed} hashes ${APPLY ? "updated" : "would be updated"}`);
if (!APPLY) console.log("Dry run only. Re-run with --apply to make these changes.");
