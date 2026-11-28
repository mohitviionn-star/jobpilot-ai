import { htmlToText, toDate, toNumber } from "../normalize";
import { countryInfo } from "../regions";
import type { NormalizedJob, SearchQuery } from "../types";

/**
 * Free remote-job boards, no API key. Verified against real responses (Nov 2026).
 * Each asks for attribution: we always show "via <board>" and link to the original posting.
 * Results are cached for 6 hours per query to keep request volume polite.
 */

const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; jobs: NormalizedJob[] }>();
const UA = { "User-Agent": "JobPilotAI/1.0 (job search assistant)", Accept: "application/json" };

async function cached(key: string, load: () => Promise<NormalizedJob[]>) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.jobs;
  const jobs = await load();
  cache.set(key, { at: Date.now(), jobs });
  return jobs;
}

const PERIOD_TO_YEAR: Record<string, number> = { hourly: 2080, hour: 2080, daily: 260, weekly: 52, monthly: 12, month: 12, annual: 1, yearly: 1, year: 1 };
const yearly = (v: unknown, period: string | null | undefined) => {
  const n = toNumber(v);
  return n == null ? null : Math.round(n * (PERIOD_TO_YEAR[(period ?? "annual").toLowerCase()] ?? 1));
};

// ---------------------------------------------------------------- Himalayas
interface HimalayasJob {
  title: string;
  companyName: string;
  companyLogo?: string | null;
  employmentType?: string | null;
  minSalary?: number | null;
  maxSalary?: number | null;
  salaryPeriod?: string | null;
  currency?: string | null;
  locationRestrictions?: string[] | null;
  description?: string | null;
  excerpt?: string | null;
  pubDate?: number | null;
  applicationLink: string;
  guid: string;
}

/** Himalayas: searchable, and every job lists which countries may apply. */
export async function searchHimalayas(q: SearchQuery): Promise<NormalizedJob[]> {
  const country = countryInfo(q.country);
  return cached(`himalayas|${q.role}|${country.name}`, async () => {
    const params = new URLSearchParams({ q: q.role, country: country.name });
    const res = await fetch(`https://himalayas.app/jobs/api/search?${params}`, { headers: UA, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Himalayas ${res.status}`);
    const json = (await res.json()) as { jobs?: HimalayasJob[] };
    return (json.jobs ?? []).map((j) => {
      const restrictions = j.locationRestrictions?.length ? j.locationRestrictions.join(", ") : "Worldwide";
      const salaryMin = yearly(j.minSalary, j.salaryPeriod);
      const salaryMax = yearly(j.maxSalary, j.salaryPeriod);
      return {
        source: "himalayas",
        externalId: j.guid,
        title: j.title.trim(),
        companyName: j.companyName.trim(),
        companyDomain: null,
        companyLogo: j.companyLogo ?? null,
        location: restrictions,
        country: null,
        workMode: "remote",
        employmentType: j.employmentType?.toLowerCase() ?? null,
        salaryMin,
        salaryMax,
        salaryCurrency: salaryMin || salaryMax ? (j.currency ?? null) : null,
        description: htmlToText(j.description ?? j.excerpt),
        applyUrl: j.applicationLink || j.guid,
        publisher: "Himalayas",
        postedAt: toDate(j.pubDate ?? null),
      } satisfies NormalizedJob;
    });
  });
}

// ---------------------------------------------------------------- Jobicy
interface JobicyJob {
  id: number;
  url: string;
  jobTitle: string;
  companyName: string;
  companyLogo?: string | null;
  jobType?: string[] | string | null;
  jobGeo?: string | null;
  jobDescription?: string | null;
  jobExcerpt?: string | null;
  pubDate?: string | null;
  annualSalaryMin?: number | string | null;
  annualSalaryMax?: number | string | null;
  salaryCurrency?: string | null;
}

/** Jobicy: remote jobs filterable by region ("geo"), using the user's own country. */
export async function searchJobicy(q: SearchQuery): Promise<NormalizedJob[]> {
  const geo = countryInfo(q.country).jobicyGeo;
  return cached(`jobicy|${q.role}|${geo}`, async () => {
    const params = new URLSearchParams({ count: "50", tag: q.role });
    if (geo) params.set("geo", geo);
    const res = await fetch(`https://jobicy.com/api/v2/remote-jobs?${params}`, { headers: UA, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Jobicy ${res.status}`);
    const json = (await res.json()) as { jobs?: JobicyJob[] };
    return (json.jobs ?? []).map((j) => {
      const salaryMin = toNumber(j.annualSalaryMin);
      const salaryMax = toNumber(j.annualSalaryMax);
      return {
        source: "jobicy",
        externalId: String(j.id),
        title: htmlToText(j.jobTitle),
        companyName: j.companyName.trim(),
        companyDomain: null,
        companyLogo: j.companyLogo ?? null,
        location: j.jobGeo || "Worldwide",
        country: null,
        workMode: "remote",
        employmentType: (Array.isArray(j.jobType) ? j.jobType.join(", ") : j.jobType)?.toLowerCase() ?? null,
        salaryMin,
        salaryMax,
        salaryCurrency: salaryMin || salaryMax ? (j.salaryCurrency ?? null) : null,
        description: htmlToText(j.jobDescription ?? j.jobExcerpt),
        applyUrl: j.url,
        publisher: "Jobicy",
        postedAt: toDate(j.pubDate ?? null),
      } satisfies NormalizedJob;
    });
  });
}

// ---------------------------------------------------------------- RemoteOK
interface RemoteOkJob {
  id?: string | number;
  position?: string;
  company?: string;
  company_logo?: string | null;
  location?: string | null;
  tags?: string[];
  salary_min?: number | null;
  salary_max?: number | null;
  description?: string | null;
  url?: string;
  apply_url?: string;
  date?: string;
}

/** RemoteOK: takes ONE tag (single word), so we use the most specific word of the role. */
export function remoteOkTag(role: string) {
  const generic = new Set(["senior", "junior", "lead", "developer", "engineer", "manager", "specialist", "sr", "jr", "staff", "principal", "head", "of", "and"]);
  const words = role.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w && !generic.has(w));
  return words[0] ?? role.toLowerCase().split(/\s+/)[0];
}

export async function searchRemoteOk(q: SearchQuery): Promise<NormalizedJob[]> {
  const tag = remoteOkTag(q.role);
  return cached(`remoteok|${tag}`, async () => {
    const res = await fetch(`https://remoteok.com/api?tag=${encodeURIComponent(tag)}`, { headers: UA, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`RemoteOK ${res.status}`);
    const json = (await res.json()) as RemoteOkJob[];
    return json
      .filter((j) => j.position && j.company) // first element is a legal notice
      .map((j) => ({
        source: "remoteok",
        externalId: String(j.id),
        title: htmlToText(j.position),
        companyName: j.company!.trim(),
        companyDomain: null,
        companyLogo: j.company_logo || null,
        location: j.location || "Worldwide",
        country: null,
        workMode: "remote",
        employmentType: null,
        salaryMin: toNumber(j.salary_min),
        salaryMax: toNumber(j.salary_max),
        salaryCurrency: j.salary_min || j.salary_max ? "USD" : null,
        description: htmlToText(j.description),
        applyUrl: j.url || j.apply_url || "https://remoteok.com",
        publisher: "RemoteOK",
        postedAt: toDate(j.date ?? null),
      }) satisfies NormalizedJob);
  });
}
