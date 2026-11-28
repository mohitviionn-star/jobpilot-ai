import { detectWorkMode, domainFromUrl, htmlToText, toDate, toNumber } from "../normalize";
import type { NormalizedJob, SearchQuery } from "../types";

/**
 * JSearch (on RapidAPI): built on Google for Jobs, so it includes listings from
 * LinkedIn, Indeed, Naukri, Glassdoor and company sites. Needs JSEARCH_RAPIDAPI_KEY.
 * Free "Basic" plan ≈ 200 requests/month, so we make ONE request per role per search.
 * Docs: https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch
 */

interface JSearchJob {
  job_id: string;
  job_title: string;
  employer_name?: string;
  employer_logo?: string | null;
  employer_website?: string | null;
  job_publisher?: string;
  job_employment_type?: string;
  job_apply_link: string;
  job_description?: string;
  job_is_remote?: boolean;
  job_city?: string | null;
  job_state?: string | null;
  job_country?: string | null;
  job_location?: string | null;
  job_posted_at_datetime_utc?: string | null;
  job_posted_at_timestamp?: number | null;
  job_min_salary?: number | null;
  job_max_salary?: number | null;
  job_salary_currency?: string | null;
}

export function jsearchConfigured() {
  return !!process.env.JSEARCH_RAPIDAPI_KEY;
}

export interface ApiQuota {
  limit: number | null;
  remaining: number | null;
  resetAt: Date | null;
}

/**
 * RapidAPI tells us the plan's quota on EVERY response:
 *   x-ratelimit-requests-limit / -remaining / -reset (seconds until the counter resets)
 */
function readQuota(res: Response): ApiQuota | null {
  const num = (h: string) => {
    const v = res.headers.get(h);
    return v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
  };
  const limit = num("x-ratelimit-requests-limit");
  const remaining = num("x-ratelimit-requests-remaining");
  const resetIn = num("x-ratelimit-requests-reset");
  if (limit == null && remaining == null) return null;
  return { limit, remaining, resetAt: resetIn != null ? new Date(Date.now() + resetIn * 1000) : null };
}

export async function searchJSearch(q: SearchQuery, onQuota?: (quota: ApiQuota) => void): Promise<NormalizedJob[]> {
  if (!jsearchConfigured()) return [];
  const query = q.remoteOnly || !q.location ? `${q.role} remote` : `${q.role} in ${q.location}`;
  const params = new URLSearchParams({ query, page: "1", num_pages: "1", date_posted: "month", country: q.country || "in" });
  if (q.remoteOnly) params.set("work_from_home", "true");

  const res = await fetch(`https://jsearch.p.rapidapi.com/search?${params}`, {
    headers: {
      "X-RapidAPI-Key": process.env.JSEARCH_RAPIDAPI_KEY!,
      "X-RapidAPI-Host": "jsearch.p.rapidapi.com",
    },
    signal: AbortSignal.timeout(30_000),
  });
  const quota = readQuota(res);
  if (quota) onQuota?.(quota);
  if (res.status === 401 || res.status === 403) throw new Error("JSearch rejected the API key (or you're not subscribed to the free plan)");
  if (res.status === 429) throw new Error("JSearch monthly free quota used up");
  if (!res.ok) throw new Error(`JSearch ${res.status}`);
  const json = (await res.json()) as { data?: JSearchJob[] };

  return (json.data ?? []).map((j) => {
    const description = htmlToText(j.job_description);
    const location = j.job_location || [j.job_city, j.job_state, j.job_country].filter(Boolean).join(", ") || null;
    return {
      source: "jsearch",
      externalId: j.job_id,
      title: j.job_title.trim(),
      companyName: j.employer_name?.trim() || "Unknown company",
      companyDomain: domainFromUrl(j.employer_website),
      companyLogo: j.employer_logo ?? null,
      location,
      country: j.job_country?.toLowerCase() ?? null,
      workMode: j.job_is_remote ? "remote" : detectWorkMode(j.job_title, description),
      employmentType: j.job_employment_type?.replace(/_/g, " ").toLowerCase() ?? null,
      salaryMin: toNumber(j.job_min_salary),
      salaryMax: toNumber(j.job_max_salary),
      salaryCurrency: j.job_salary_currency ?? null,
      description,
      applyUrl: j.job_apply_link,
      publisher: j.job_publisher ?? null,
      postedAt: j.job_posted_at_datetime_utc ? toDate(j.job_posted_at_datetime_utc) : toDate(j.job_posted_at_timestamp ?? null),
    } satisfies NormalizedJob;
  });
}
