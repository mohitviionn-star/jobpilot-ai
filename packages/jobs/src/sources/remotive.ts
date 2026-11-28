import { htmlToText, toDate } from "../normalize";
import type { NormalizedJob, SearchQuery } from "../types";

/**
 * Remotive: free remote-jobs API, no key.
 * Docs/terms: https://remotive.com/api-documentation (link back to Remotive; keep request volume low).
 * We cache each query for 6 hours to stay polite.
 */

const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; jobs: NormalizedJob[] }>();

interface RemotiveJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  company_logo?: string | null;
  company_logo_url?: string | null;
  job_type?: string;
  publication_date?: string;
  candidate_required_location?: string;
  salary?: string;
  description?: string;
}

export async function searchRemotive(q: SearchQuery): Promise<NormalizedJob[]> {
  const key = q.role.toLowerCase().trim();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.jobs;

  const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(q.role)}&limit=50`;
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Remotive ${res.status}`);
  const json = (await res.json()) as { jobs?: RemotiveJob[] };

  const jobs: NormalizedJob[] = (json.jobs ?? []).map((j) => ({
    source: "remotive",
    externalId: String(j.id),
    title: j.title.trim(),
    companyName: j.company_name.trim(),
    companyDomain: null,
    companyLogo: j.company_logo_url || j.company_logo || null,
    location: j.candidate_required_location || "Remote",
    country: null,
    workMode: "remote",
    employmentType: j.job_type?.replace(/_/g, " ") ?? null,
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    // Remotive salary is free text ("$80k - $100k"): keep it visible inside the description
    description: (j.salary ? `Salary: ${j.salary}\n\n` : "") + htmlToText(j.description),
    applyUrl: j.url,
    publisher: "Remotive",
    postedAt: toDate(j.publication_date),
  }));

  cache.set(key, { at: Date.now(), jobs });
  return jobs;
}
