import { detectWorkMode, domainFromUrl, htmlToText, toDate, toNumber } from "../normalize";
import type { NormalizedJob, SearchQuery } from "../types";

/**
 * JSearch (on RapidAPI): built on Google for Jobs, so it includes listings from
 * LinkedIn, Indeed, Naukri, Glassdoor and company sites. Needs JSEARCH_RAPIDAPI_KEY.
 * Free "Basic" plan = 200 requests/month (hard limit, never billed), so we make ONE request per role per search.
 * Docs: https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch
 *
 * API v5 (verified against a real response, Nov 2026):
 *   GET /search-v2?query=&location=&country=&date_posted=&num_pages=&work_from_home=
 *   -> { status, request_id, parameters, data: { jobs: [...], cursor } }
 *   Salary has job_salary_period (HOUR/MONTH/YEAR) and no currency field.
 */

const CURRENCY_BY_COUNTRY: Record<string, string> = { in: "INR", us: "USD", gb: "GBP", ca: "CAD", au: "AUD", sg: "SGD", de: "EUR", fr: "EUR", nl: "EUR", ie: "EUR", es: "EUR", it: "EUR", ae: "AED" };

/** Convert hourly/monthly pay to yearly so it can be compared with the user's yearly minimum. */
function toYearly(value: number | null, period: string | null | undefined): number | null {
  if (value == null) return null;
  switch ((period ?? "").toUpperCase()) {
    case "HOUR":
      return Math.round(value * 2080);
    case "DAY":
      return Math.round(value * 260);
    case "WEEK":
      return Math.round(value * 52);
    case "MONTH":
      return Math.round(value * 12);
    default:
      return value; // YEAR or unknown
  }
}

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
  job_salary_period?: string | null;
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

/** Extra JSearch filters (used by saved LinkedIn searches). */
export interface JSearchExtras {
  datePosted?: "today" | "3days" | "week" | "month" | "all";
  employmentTypes?: string[]; // FULLTIME, PARTTIME, CONTRACTOR, INTERN
  jobRequirements?: string[]; // under_3_years_experience, more_than_3_years_experience, no_experience, no_degree
  /** pages of ~10 results (default 1). Assume each page counts against the monthly quota. */
  numPages?: number;
}

export async function searchJSearch(q: SearchQuery, onQuota?: (quota: ApiQuota) => void, extras: JSearchExtras = {}): Promise<NormalizedJob[]> {
  if (!jsearchConfigured()) return [];
  const pages = Math.max(1, Math.min(3, Math.round(extras.numPages ?? 1)));
  const params = new URLSearchParams({ query: q.role, num_pages: String(pages), date_posted: extras.datePosted ?? "month", country: q.country || "in" });
  if (q.location && !q.remoteOnly) params.set("location", q.location);
  if (q.remoteOnly) params.set("work_from_home", "true");
  if (extras.employmentTypes?.length) params.set("employment_types", extras.employmentTypes.join(","));
  if (extras.jobRequirements?.length) params.set("job_requirements", extras.jobRequirements.join(","));

  const res = await fetch(`https://jsearch.p.rapidapi.com/search-v2?${params}`, {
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
  const json = (await res.json()) as { data?: JSearchJob[] | { jobs?: JSearchJob[] } };
  // v5 returns { data: { jobs } }; older versions returned { data: [...] }. Accept both.
  const list = Array.isArray(json.data) ? json.data : (json.data?.jobs ?? []);

  return list.map((j) => {
    const description = htmlToText(j.job_description);
    const location = j.job_location || [j.job_city, j.job_state, j.job_country].filter(Boolean).join(", ") || null;
    const country = j.job_country?.toLowerCase() ?? null;
    const salaryMin = toYearly(toNumber(j.job_min_salary), j.job_salary_period);
    const salaryMax = toYearly(toNumber(j.job_max_salary), j.job_salary_period);
    return {
      source: "jsearch",
      externalId: j.job_id,
      title: j.job_title.trim(),
      companyName: j.employer_name?.trim() || "Unknown company",
      companyDomain: domainFromUrl(j.employer_website),
      companyLogo: j.employer_logo ?? null,
      location,
      country,
      workMode: j.job_is_remote ? "remote" : detectWorkMode(j.job_title, description),
      employmentType: j.job_employment_type?.replace(/_/g, " ").toLowerCase() ?? null,
      salaryMin,
      salaryMax,
      salaryCurrency: salaryMin || salaryMax ? (CURRENCY_BY_COUNTRY[country ?? ""] ?? null) : null,
      description,
      applyUrl: j.job_apply_link,
      publisher: j.job_publisher ?? null,
      postedAt: j.job_posted_at_datetime_utc ? toDate(j.job_posted_at_datetime_utc) : toDate(j.job_posted_at_timestamp ?? null),
    } satisfies NormalizedJob;
  });
}
