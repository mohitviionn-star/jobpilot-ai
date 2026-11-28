import { detectWorkMode, htmlToText, toDate, toNumber } from "../normalize";
import type { NormalizedJob, SearchQuery } from "../types";

/**
 * Adzuna: large job aggregator with a free developer API (needs ADZUNA_APP_ID + ADZUNA_APP_KEY).
 * Strong India coverage (country "in"). Note: descriptions are short snippets.
 * Docs: https://developer.adzuna.com/docs/search
 */

const SUPPORTED = new Set(["gb", "us", "in", "de", "fr", "au", "ca", "nl", "sg", "at", "be", "br", "ch", "es", "it", "mx", "nz", "pl", "za"]);
const CURRENCY: Record<string, string> = { in: "INR", gb: "GBP", us: "USD", de: "EUR", fr: "EUR", nl: "EUR", at: "EUR", be: "EUR", es: "EUR", it: "EUR", au: "AUD", ca: "CAD", sg: "SGD", ch: "CHF", nz: "NZD", za: "ZAR", pl: "PLN", br: "BRL", mx: "MXN" };

interface AdzunaJob {
  id: string;
  title: string;
  description?: string;
  redirect_url: string;
  created?: string;
  company?: { display_name?: string };
  location?: { display_name?: string; area?: string[] };
  salary_min?: number;
  salary_max?: number;
  contract_time?: string;
  contract_type?: string;
}

export function adzunaConfigured() {
  return !!(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY);
}

export async function searchAdzuna(q: SearchQuery): Promise<NormalizedJob[]> {
  if (!adzunaConfigured()) return [];
  const country = SUPPORTED.has(q.country) ? q.country : "in";
  const params = new URLSearchParams({
    app_id: process.env.ADZUNA_APP_ID!,
    app_key: process.env.ADZUNA_APP_KEY!,
    what: q.role,
    results_per_page: "50",
    max_days_old: "30",
    sort_by: "date",
  });
  if (q.location && !q.remoteOnly) params.set("where", q.location);
  if (q.remoteOnly) params.set("what_or", "remote");

  const res = await fetch(`https://api.adzuna.com/v1/api/jobs/${country}/search/1?${params}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error("Adzuna rejected the API key");
  if (!res.ok) throw new Error(`Adzuna ${res.status}`);
  const json = (await res.json()) as { results?: AdzunaJob[] };

  return (json.results ?? []).map((j) => {
    const description = htmlToText(j.description);
    return {
      source: "adzuna",
      externalId: String(j.id),
      title: htmlToText(j.title),
      companyName: j.company?.display_name?.trim() || "Unknown company",
      companyDomain: null,
      companyLogo: null,
      location: j.location?.display_name ?? null,
      country,
      workMode: detectWorkMode(j.title, description),
      employmentType: [j.contract_time, j.contract_type].filter(Boolean).join(", ").replace(/_/g, " ") || null,
      salaryMin: toNumber(j.salary_min),
      salaryMax: toNumber(j.salary_max),
      salaryCurrency: j.salary_min || j.salary_max ? (CURRENCY[country] ?? null) : null,
      description,
      applyUrl: j.redirect_url,
      publisher: "Adzuna",
      postedAt: toDate(j.created),
    } satisfies NormalizedJob;
  });
}
