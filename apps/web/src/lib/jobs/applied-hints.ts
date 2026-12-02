/**
 * "Did I already apply here?" hints for the job list.
 *
 * The exact same job keeps its Applied status forever (one match row per job), so it never
 * comes back as new. But job boards often re-post the same role under a slightly different
 * company name ("Photon Interactive UK Limited" vs "Photon"), which looks like a new job.
 * These hints catch that, with plain text rules (no AI):
 *   - "role":    same core company + same job title as something you applied to
 *   - "company": same core company, different role
 */

// words that don't identify a company ("Photon Interactive UK Limited" → "photon")
const NOISE = new Set(
  "the a an and of ltd limited inc llc llp plc pvt private pte gmbh co corp corporation company group holdings uk us usa india global international interactive technologies technology tech solutions software services systems labs digital consulting it".split(
    " ",
  ),
);

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** The identifying part of a company name: its first meaningful word ("photon"). */
export function companyCore(name: string): string {
  const w = words(name);
  return w.find((x) => !NOISE.has(x) && x.length > 1) ?? w.join(" ");
}

const titleKey = (title: string) => words(title).join(" ");

export interface AppliedHint {
  kind: "role" | "company";
  company: string;
  title: string;
  appliedAt: string | null;
}

type Item = { job_id: string; status: string; applied_at: string | null; job: { title: string; company_name: string } };

/** For every job you have NOT applied to: the closest earlier application it resembles, if any. */
export function appliedHints(items: Item[]): Map<string, AppliedHint> {
  const applied = items.filter((m) => m.status === "applied");
  const byCompany = new Map<string, Item[]>();
  for (const a of applied) {
    const k = companyCore(a.job.company_name);
    byCompany.set(k, [...(byCompany.get(k) ?? []), a]);
  }
  const out = new Map<string, AppliedHint>();
  if (!applied.length) return out;
  for (const m of items) {
    if (m.status === "applied") continue;
    const same = byCompany.get(companyCore(m.job.company_name));
    if (!same?.length) continue;
    const role = same.find((a) => titleKey(a.job.title) === titleKey(m.job.title));
    const hit = role ?? same[0];
    out.set(m.job_id, { kind: role ? "role" : "company", company: hit.job.company_name, title: hit.job.title, appliedAt: hit.applied_at });
  }
  return out;
}
